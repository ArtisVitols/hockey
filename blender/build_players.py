"""Build the hockey skater, goalie and sticks, and export them for the game.

    python3 blender/fetch_source.py
    blender -b --factory-startup -P blender/build_players.py -- [skater|goalie]

Units are metres. Modelling space is Blender's: +X character left, -Y forward,
+Z up, ice at z=0. The body is the CC0 MakeHuman base mesh in its T-pose. All
hockey equipment is generated here. Every level of detail is decimated first
and receives its UVs, skin weights and ambient occlusion afterwards, so lower
levels never inherit damaged attributes.

UV layout. `jersey` uses a flat front/back sewing pattern (JERSEY_*), `kit`
uses a 256 px palette (swatches, sock stripes, face). src/players/kit.ts paints
both, so constants shared with it are marked KIT.
"""
import bmesh, bpy, gzip, json, math, sys
import numpy as np
from pathlib import Path
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'source'
OUT = ROOT.parent / 'public/assets/models'
STATURE, SKATE = 1.80, 0.072

# KIT: jersey pattern spans x in [-W,W] and z in [Z0,Z1]; front is the top half
JERSEY_W, JERSEY_Z0, JERSEY_Z1 = 0.80, 0.72, 1.67
# KIT: palette swatches, 4 columns x 8 rows in the left half of the texture
SW = {n: i for i, n in enumerate([
    'jersey', 'pants', 'accent', 'shell', 'white', 'steel', 'rubber', 'skin',
    'glove', 'lace', 'pad', 'cage', 'shaft', 'tape', 'boot', 'dark', 'hair'])}
FACE_SPAN = 0.24  # KIT: metres covered by the face tile, centred on the eyes

LEVELS = (1.0, 0.33, 0.11)


# ---------------------------------------------------------------- body source
MALE = [
    ('caucasian-male-young', 1.0),
    ('universal-male-young-averagemuscle-averageweight', 0.45),
    ('universal-male-young-maxmuscle-averageweight', 0.55),
]


def both(name, amount):
    return [(f'l-{name}', amount), (f'r-{name}', amount)]


# The heads a skater can have: face shape, beard and hair at the neck. The
# look of each player is picked in src/players/looks.ts, which knows the count.
BODY = MALE[1:]
HEADS = [
    dict(shape=MALE, beard=None),
    dict(shape=[*MALE, ('head-square', .8), ('chin-width-incr', .7), ('nose-hump-incr', .9), ('chin-cleft-incr', .6)], beard='full'),
    dict(shape=[('african-male-young', 1), *BODY, ('chin-prominent-incr', .3)], beard='goatee'),
    dict(shape=[('asian-male-young', 1), *BODY, *both('cheek-bones-incr', .5)], beard=None, flow=True),
    dict(shape=[*MALE, ('head-oval', .9), ('nose-scale-vert-incr', .5), ('chin-height-incr', .5), *both('cheek-volume-decr', .8)], beard='long', flow=True),
    dict(shape=[*MALE, ('head-round', .9), ('nose-point-up', .6), ('nose-curve-concave', .5), *both('cheek-volume-incr', .7), ('chin-height-decr', .4)], beard=None, flow=True),
    dict(shape=[('african-male-young', .5), ('caucasian-male-young', .5), *BODY, ('head-rectangular', .7), ('nose-width2-incr', .5), ('mouth-lowerlip-volume-incr', .5)], beard='full'),
    dict(shape=[*MALE, ('head-triangular', .7), ('nose-volume-incr', .7), ('mouth-scale-horiz-incr', .6), ('chin-prominent-incr', .7)], beard='moustache'),
]


def load_body(shape=MALE):
    verts, faces, group = [], [], ''
    for line in open(SRC / 'base.obj'):
        if line.startswith('v '):
            verts.append([float(v) for v in line.split()[1:4]])
        elif line.startswith('g '):
            group = line[2:].strip()
        elif line.startswith('f '):
            faces.append((group, [int(v.split('/')[0]) - 1 for v in line.split()[1:]]))
    v = np.array(verts)
    for name, amount in shape:
        for line in gzip.open(SRC / f'{name}.target.gz', 'rt'):
            if line.startswith('#') or not line.strip():
                continue
            i, x, y, z = line.split()
            v[int(i)] += amount * np.array([float(x), float(y), float(z)])
    v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    body = sorted({i for g, f in faces if g == 'body' for i in f})
    lo, hi = v[body, 2].min(), v[body, 2].max()
    scale = STATURE / (hi - lo)
    v = v * scale
    v[:, 2] += SKATE - lo * scale
    groups = {}
    for g, f in faces:
        groups.setdefault(g, []).append(f)
    return v, groups, np.array(body)


def load_rig(v, groups):
    spec = json.load(open(SRC / 'rig.mixamo.json'))['bones']
    cubes = {g: v[sorted({i for f in fs for i in f})].mean(0) for g, fs in groups.items() if g.startswith('joint-')}
    bones = {}
    for name, b in spec.items():
        short = name.split(':')[1]
        if any(f in short for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')):
            continue
        ends = []
        for end in ('head', 'tail'):
            e = b[end]
            ends.append(cubes[e['cube_name']] if e['strategy'] == 'CUBE' else v[e['vertex_indices']].mean(0))
        bones[short] = dict(head=ends[0], tail=ends[1], parent=b['parent'].split(':')[-1] or None)
    # the file is alphabetical, transforms need parents first
    def depth(n):
        return 0 if bones[n]['parent'] not in bones else 1 + depth(bones[n]['parent'])
    bones = {n: bones[n] for n in sorted(bones, key=depth)}
    names = list(bones)
    weights = np.zeros((len(v), len(names)))
    for name, rows in json.load(open(SRC / 'weights.mixamo.json'))['weights'].items():
        short = name.split(':')[1]
        for side in ('Left', 'Right'):
            if short.startswith(side + 'Hand'):
                short = side + 'Hand'
        if short.endswith('ToeBase'):
            short = short.replace('ToeBase', 'Foot')
        if short in bones:
            k = names.index(short)
            for i, w in rows:
                if i < len(v):
                    weights[i, k] += w
    total = weights.sum(1, keepdims=True)
    return bones, names, weights / np.where(total > 0, total, 1)


# ---------------------------------------------------------------- geometry
def ring(center, u, w, a, b, n=20, p=2.4):
    """Superellipse cross-section around `center` in the plane of u and w."""
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    x = np.sign(c) * np.abs(c) ** (2 / p) * a
    y = np.sign(s) * np.abs(s) ** (2 / p) * b
    return np.asarray(center) + x[:, None] * np.asarray(u, float) + y[:, None] * np.asarray(w, float)


def loft(rings, cap=True):
    n = len(rings[0])
    v = np.concatenate(rings)
    f = []
    for r in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i])
    if cap:
        f += [list(range(n))[::-1], [(len(rings) - 1) * n + i for i in range(n)]]
    return v, f


def tube(path, radius, n=8, squash=1.0, up=(0, 0, 1), p=2.0):
    path = np.asarray(path, float)
    radius = np.broadcast_to(radius, len(path))
    rings = []
    for i, c in enumerate(path):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        u = np.cross(d, up)
        if np.linalg.norm(u) < 1e-3:
            u = np.cross(d, (1, 0, 0))
        u /= np.linalg.norm(u)
        rings.append(ring(c, u, np.cross(u, d), radius[i], radius[i] * squash, n, p))
    return loft(rings)


def box(center, size, axes=np.eye(3), r=0.25):
    """Bevelled box: three rings give a rounded edge at very low cost."""
    x, y, z = np.asarray(size, float) / 2
    ax = np.asarray(axes, float)
    e = min(x, y, z) * r
    c = np.asarray(center, float)
    return loft([ring(c + ax[2] * h, ax[0], ax[1], x - q, y - q, 12, 6)
                 for h, q in ((-z, e), (-z + e, 0), (z - e, 0), (z, e))])


def join(parts):
    vs, fs, base = [], [], 0
    for v, f in parts:
        vs.append(v)
        fs += [[i + base for i in q] for q in f]
        base += len(v)
    return np.concatenate(vs), fs


def mirror(part):
    v, f = part
    return v * [-1, 1, 1], [q[::-1] for q in f]


def to_mesh(v, f, name='tmp'):
    m = bpy.data.meshes.new(name)
    m.from_pydata(np.asarray(v).tolist(), [], f, shade_flat=False)
    m.validate()
    m.update()
    return m


def modified(v, f, *mods):
    """Run geometry through Blender modifiers and return plain arrays."""
    o = bpy.data.objects.new('tmp', to_mesh(v, f))
    bpy.context.collection.objects.link(o)
    for kind, opts in mods:
        m = o.modifiers.new(kind, kind)
        for k, val in opts.items():
            setattr(m, k, val)
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    m = e.to_mesh()
    v2 = np.empty(len(m.vertices) * 3)
    m.vertices.foreach_get('co', v2)
    f2 = [list(p.vertices) for p in m.polygons]
    e.to_mesh_clear()
    bpy.data.objects.remove(o)
    return v2.reshape(-1, 3), f2


def weld(parts, voxel, smooth=8):
    return modified(*join(parts), ('REMESH', dict(mode='VOXEL', voxel_size=voxel)),
                    ('SMOOTH', dict(factor=0.5, iterations=smooth)))


def tris(f):
    return sum(len(q) - 2 for q in f)


def outward(v, f):
    """Orient every connected piece so its faces point outside."""
    b = bmesh.new()
    vs = [b.verts.new(p) for p in np.asarray(v).tolist()]
    for q in f:
        try:
            b.faces.new([vs[i] for i in q])
        except ValueError:
            pass  # duplicate face
    b.verts.index_update()
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    out = [[x.index for x in q.verts] for q in b.faces]
    b.free()
    return v, out


def decimate(v, f, target):
    n = tris(f)
    if n <= target:
        return modified(v, f, ('TRIANGULATE', {}))
    return modified(v, f, ('TRIANGULATE', {}), ('DECIMATE', dict(ratio=target / n)))


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- parts
class Part:
    """One piece of equipment. `uv` maps (verts, face normals, faces) to loops."""

    def __init__(self, geo, budget, swatch=None, bone=None, uv=None, mat='kit', angle=40, only=None, weights=None, choice=''):
        self.choice = choice
        self.v, self.f = geo if mat == 'glass' or weights == 'body' else outward(*geo)
        self.budget, self.swatch, self.bone, self.uv = budget, swatch, bone, uv
        self.mat, self.angle, self.only, self.weights = mat, angle, only, weights


def swatch_uv(name):
    i = SW[name]
    return ((i % 4 + 0.5) / 8, 1 - (i // 4 + 0.5) / 8)


def sock_uv(z0, z1):
    # KIT: stripes live in the lower right quarter, v runs up the leg
    return lambda v, n: np.stack([np.full(len(v), 0.75), 0.02 + 0.46 * np.clip((v[:, 2] - z0) / (z1 - z0), 0, 1)], 1)


def straighten(v, body, bones, names, w):
    """Repose the relaxed MakeHuman body into a true T-pose.

    Each limb segment gets the rotation that aligns it with its target
    direction, applied through the skin weights. Gear hides the joints.
    """
    turn, at = {}, {}
    for n, b in bones.items():
        parent = b['parent']
        R = turn.get(parent, np.eye(3))
        side = 1 if n.startswith('Left') else -1
        tip = {'Arm': 'ForeArm', 'ForeArm': 'Hand', 'UpLeg': 'Leg', 'Leg': 'Foot'}
        part = n.replace('Left', '').replace('Right', '')
        here = b['head'] if parent not in at else at[parent] + turn[parent] @ (b['head'] - bones[parent]['head'])
        if part in tip:
            d = bones[n.replace(part, tip[part])]['head'] - b['head']
            goal = Vector((side, 0, 0)) if 'Arm' in part else Vector((side * 0.045, 0.02 if part == 'Leg' else -0.03, -1))
            R = np.array(Vector(d).rotation_difference(goal).to_matrix())
        elif part in ('Foot', 'ToeBase'):
            R = np.eye(3)
        turn[n], at[n] = R, here
    out = np.zeros_like(v)
    for k, n in enumerate(names):
        out += w[:, k:k + 1] * ((v - bones[n]['head']) @ turn[n].T + at[n])
    lost = w.sum(1) < 0.5
    out[lost] = v[lost]
    drop = SKATE - out[body, 2].min()
    out[:, 2] += drop
    for n, b in bones.items():
        tail = at[n] + turn[n] @ (b['tail'] - b['head'])
        b['head'], b['tail'] = at[n] + [0, 0, drop], tail + [0, 0, drop]
    return out


class Player:
    def __init__(self, goalie):
        self.goalie = goalie
        self.v, self.groups, self.body = load_body()
        self.bones, self.names, self.w = load_rig(self.v, self.groups)
        self.v = straighten(self.v, self.body, self.bones, self.names, self.w)
        self.parts = []
        eyes = self.v[sorted({i for f in self.groups['helper-l-eye'] for i in f})]
        self.eye = eyes.mean(0)
        self.head()
        self.helmet()
        self.jersey()
        self.pants()
        for side in (1, -1):
            self.leg(side)
            self.skate(side)
            self.glove(side)

    def J(self, name, end='head'):
        return self.bones[name][end]

    def add(self, geo, budget, *a, **k):
        self.parts.append(Part(geo, budget, *a, **k))

    def sided(self, geo, side):
        return geo if side == 1 else mirror(geo)

    # ---- head: real face, everything below the collar is dropped
    def head(self):
        if self.goalie:
            return self.face(self.v, '')
        flat, _, _ = load_body()
        for i, look in enumerate(HEADS):
            v = self.v + load_body(look['shape'])[0] - flat
            eyes = [i for f in self.groups['helper-l-eye'] for i in f]
            v[:, 1:] += self.eye[1:] - v[eyes].mean(0)[1:]
            # only the face differs: the crown and the ears stay in the helmet
            dz, back = self.v[:, 2] - self.eye[2], self.v[:, 1] - self.eye[1]
            keep = np.maximum(smoothstep(0.034, 0.055, dz), smoothstep(0.045, 0.075, back))[:, None]
            v = v * (1 - keep) + self.v * keep
            self.face(v, f'head{i}', look)

    def beard(self, v, faces, look, choice):
        """Hair grown out of the face itself, thinning to nothing at its edge."""
        x, back, dz = (self.v - self.eye * [0, 1, 1]).T
        x = np.abs(x)
        # distance below the line from the sideburn to the corner of the mouth
        cheek = np.interp(x, [0, 0.026, 0.05, 0.066, 0.08], [-0.052, -0.054, -0.047, -0.022, 0.0]) - dz
        mouth = 1 - smoothstep(0.75, 1.1, np.hypot(x / 0.027, (dz + 0.067) / 0.0105))
        front = 1 - smoothstep(0.085, 0.105, back)
        lip = 1 - smoothstep(0.7, 1.15, np.hypot(x / 0.034, (dz + 0.052 + 9 * x ** 2) / 0.0075))
        chin = 1 - smoothstep(0.7, 1.1, np.hypot(x / 0.031, (dz + 0.099) / 0.026))
        full = smoothstep(0, 0.012, cheek) * smoothstep(-0.150, -0.122, dz) * front * (1 - mouth)
        grow = dict(full=(full, 0.0075), long=(full, 0.0115), goatee=(np.maximum(chin * (1 - mouth), lip), 0.0065), moustache=(lip, 0.0075)).get(look.get('beard'))
        flow = smoothstep(0.112, 0.128, back) * smoothstep(-0.105, -0.09, dz) * smoothstep(-0.02, -0.035, dz)
        for mask, depth, down in filter(None, [
                grow and (*grow, 0.028 if look['beard'] == 'long' else 0.004), look.get('flow') and (flow, 0.02, 0.012)]):
            pick = [q for q in faces if mask[q].max() > 0.02]
            used = sorted({i for q in pick for i in q})
            ix = {i: k for k, i in enumerate(used)}
            m = to_mesh(v[used], [[ix[i] for i in q] for q in pick])
            n = np.array([p.normal for p in m.vertices])
            k = mask[used]
            out = v[used] + n * (depth * k ** 0.6 - 0.0012)[:, None]
            # the tip of the chin carries the longest hair
            tip = k * smoothstep(-0.075, -0.115, dz[used]) * (1 - smoothstep(0.02, 0.06, x[used])) if down != 0.012 else k
            out[:, 2] -= tip * down
            geo = modified(out, [[ix[i] for i in q] for q in pick], ('SUBSURF', dict(levels=1)), ('SOLIDIFY', dict(thickness=0.003, offset=-1)))
            # clumps
            p, f = geo
            fine = np.sin(p[:, 0] * 900 + 2 * np.sin(p[:, 2] * 160)) * np.sin(p[:, 2] * 260 + p[:, 0] * 90)
            p[:, 1] -= 0.0011 * fine
            self.add((p, f), 620, 'hair', 'Head', choice=choice, only=(0, 1), angle=180)

    def face(self, body, choice, look={}):
        cut = self.J('Neck')[2] - 0.055
        f = [q for q in self.groups['body'] if self.v[q, 2].min() > cut and abs(self.v[q, 0]).max() < 0.13]
        f += self.groups['helper-l-eye'] + self.groups['helper-r-eye']
        used = sorted({i for q in f for i in q})
        ix = {i: k for k, i in enumerate(used)}
        v = body[used]
        eye = self.eye
        # painted eyes and lips sit at the same place for every face shape
        near = lambda dz: self.body[np.argmin(np.abs(self.v[self.body, 0]) * 4 + np.abs(self.v[self.body, 2] - eye[2] - dz) + self.v[self.body, 1])]
        lips = near(-0.067)
        wide = eye[0] / body[sorted({i for f in self.groups['helper-l-eye'] for i in f}), 0].mean()
        low = (self.v[lips, 2] - eye[2]) / (body[lips, 2] - eye[2])

        def uv(p, n):
            # KIT: face tile in the upper right quarter
            dz = p[:, 2] - eye[2]
            u = 0.5 + p[:, 0] * wide / FACE_SPAN
            t = 0.5 + np.where(dz < 0, dz * low, dz) / FACE_SPAN
            return np.stack([0.5 + 0.5 * np.clip(u, 0.02, 0.98), 0.5 + 0.5 * np.clip(t, 0.02, 0.98)], 1)

        self.add((v, [[ix[i] for i in q] for q in f]), 1500 if self.goalie else 2900, uv=uv, weights='body', angle=180, choice=choice)
        if look:
            self.beard(body, f, look, choice)

    # ---- helmet, visor / goalie mask
    def shell(self, grow, rim, rows=11, n=36, ridge=0.006, spine=0.0):
        top = self.v[self.body, 2].max() + 0.022 + grow
        c = np.array([0, self.eye[1] + 0.088, self.eye[2] + 0.012])
        az = np.linspace(0, 2 * math.pi, n, endpoint=False)
        low = rim(az)
        rings = []
        for r in range(rows + 1):
            t = r / rows
            ang = 0.06 + t * (math.pi / 2 - 0.06)
            z = np.where(t < 1, c[2] + 0.02 + (top - c[2] - 0.02) * math.cos(ang), 0) if t < 0.62 else None
            zt = c[2] + 0.02 + (top - c[2] - 0.02) * math.cos(0.06 + 0.62 * (math.pi / 2 - 0.06))
            if z is None:
                z = zt + (low - zt) * (t - 0.62) / 0.38
            s = min(1, math.sin(ang) ** 0.72 * 1.02)
            wide = (0.089 + grow) * s
            deep = np.where(np.cos(az) > 0, 0.112 + grow, 0.116 + grow) * s
            x = np.sin(az) * wide
            y = -np.cos(az) * deep
            # two raised crown ridges and a side crease give the shell its shape
            bump = ridge * np.exp(-((np.abs(x) - 0.038) / 0.012) ** 2) * (1 - t) ** 0.4
            bump += 0.5 * ridge * smoothstep(0.55, 0.62, t) * (np.cos(az) < 0.75)
            # raised centre rail that runs over the crown to the back
            bump += spine * np.exp(-(x / 0.024) ** 4) * (np.cos(az) < 0.9) * (1 - 0.6 * t)
            k = 1 + bump / 0.1
            rings.append(np.stack([c[0] + x * k, c[1] + y * k, np.broadcast_to(z, n) + bump], 1))
        last = rings[-1]
        inner = last.copy()
        inner[:, :2] = c[:2] + (last[:, :2] - c[:2]) * 0.93
        inner[:, 2] += 0.008
        return loft(rings + [inner], cap=False), c

    def helmet(self):
        ez = self.eye[2]
        if self.goalie:
            rim = lambda a: ez + np.interp(np.cos(a), [-1, -0.2, 0.5, 0.75, 1], [-0.055, -0.06, -0.12, 0.052, 0.055])
            geo, c = self.shell(0.012, rim, n=44, ridge=0.003)
            v, f = geo
            self.add((v, f + [list(range(44))]), 2200, 'pad', 'Head')
            # chin bowl and wire cage
            pts = lambda z, y, w: [(math.sin(t) * w, c[1] - math.cos(t) * y, z) for t in np.linspace(-1.15, 1.15, 13)]
            self.add(tube(pts(ez - 0.115, 0.132, 0.1), 0.02, 8, 1.5), 260, 'accent', 'Head')
            bars = [tube(pts(ez + dz, 0.134 + 0.01 * math.cos(dz * 20), 0.103), 0.0032, 5) for dz in np.linspace(-0.088, 0.045, 6)]
            for x in (-0.055, -0.02, 0.02, 0.055):
                y = c[1] - 0.137 * math.sqrt(1 - (x / 0.13) ** 2)
                bars.append(tube([(x, y, ez - 0.105), (x * 1.02, y - 0.006, ez - 0.03), (x, y, ez + 0.056)], 0.0032, 5))
            self.add(join(bars), 700, 'cage', 'Head', only=(0, 1))
            self.add(box((0, c[1] - 0.098, ez - 0.165), (0.12, 0.012, 0.07)), 60, 'dark', 'Head')
            return
        rim = lambda a: ez + np.interp(np.cos(a), [-1, -0.45, 0.05, 0.3, 0.6, 1], [-0.05, -0.05, -0.052, 0.0, 0.05, 0.053])
        top = self.v[self.body, 2].max()
        for style in (0, 1):
            choice = f'helmet{style}'
            geo, c = self.shell(0.0, rim) if style == 0 else self.shell(0.003, rim, n=40, ridge=-0.004, spine=0.009)
            v, f = geo
            self.add((v, f + [list(range(40 if style else 36))]), 1700, 'shell', 'Head', choice=choice)
            vents = []
            for side in (-1, 1):
                if style == 0:
                    for y in (-0.055, -0.01, 0.035):
                        vents.append(box((side * 0.019, c[1] + y, top + 0.017 - abs(y + 0.01) * 0.22), (0.012, 0.03, 0.012)))
                else:
                    # three long slots along each side
                    for k, z in enumerate((0.066, 0.083, 0.1)):
                        a = math.asin(min(1, (z - 0.02) / 0.13))
                        vents.append(box((side * (0.0915 * math.cos(a) - 0.0045), c[1] + 0.012 + 0.012 * k, ez + z - 0.004), (0.02, 0.058 - 0.006 * k, 0.0075)))
                    vents.append(box((side * 0.03, c[1] + 0.106, ez + 0.05), (0.02, 0.016, 0.034)))
                vents.append(box((side * (0.092 + 0.003 * style), c[1] + 0.005, ez - 0.012), (0.006, 0.036, 0.046)))
            self.add(join(vents), 260, 'dark', 'Head', only=(0, 1), choice=choice)
        # visor: curved polycarbonate shield from brow to nose
        az = np.linspace(-1.28, 1.28, 17)
        rows = []
        for t in np.linspace(0, 1, 4):
            z = ez + 0.052 - t * (0.094 + 0.012 * np.cos(az * 1.2))
            grow = 0.017 + 0.006 * t
            rows.append(np.stack([np.sin(az) * (0.09 + grow), c[1] - np.cos(az) * (0.112 + grow), z], 1))
        n = len(az)
        quads = [[r * n + i, r * n + i + 1, (r + 1) * n + i + 1, (r + 1) * n + i] for r in range(3) for i in range(n - 1)]
        self.add((np.concatenate(rows), quads), 100, 'white', 'Head', mat='glass', only=(0, 1))
        for side in (-1, 1):
            chin = self.eye + [0, 0.0, -0.118]
            strap = [(side * 0.09, c[1] + 0.005, ez - 0.04), (side * 0.074, c[1] - 0.03, ez - 0.09), (0, chin[1] + 0.012, chin[2])]
            self.add(tube(strap, 0.005, 5), 24, 'dark', 'Head', only=(0,))

    # ---- jersey over shoulder and elbow pads
    def jersey(self):
        self.sweater('', 1.14 if self.goalie else 1.0, 1.1 if self.goalie else 1.0, 0.0)
        if not self.goalie:
            self.sweater('broad', 1.075, 1.07, 2.1) # heavier players

    def sweater(self, choice, wide, sleeves, phase):
        sh, el, wr = self.J('LeftArm'), self.J('LeftForeArm'), self.J('LeftHand')
        hip = self.J('Hips')[2]
        X, Y = np.array([1, 0, 0.0]), np.array([0, 1.0, 0])
        cy = 0.01
        top = sh[2]
        torso = [(hip - 0.165, 0.25, 0.192, 0.0), (hip - 0.15, 0.262, 0.204, 0.0), (hip - 0.02, 0.256, 0.2, 0.0),
                 (hip + 0.12, 0.25, 0.19, 0.0), (hip + 0.26, 0.264, 0.192, -0.004), (top - 0.09, 0.29, 0.19, 0.0),
                 (top - 0.01, 0.29, 0.17, 0.006), (top + 0.055, 0.24, 0.135, 0.012), (top + 0.09, 0.14, 0.1, 0.012),
                 (top + 0.105, 0.082, 0.078, 0.006)]
        body = loft([ring((0, cy + y, z), X, Y, a * wide, b * wide, 28, 2.6) for z, a, b, y in torso])
        parts = [body]
        Z = np.array([0, 0, 1.0])
        L = lambda p, q, t: p + (q - p) * t
        for side in (1, -1):
            sleeve = [(L(sh, el, -0.2), .112, .112), (L(sh, el, .1), .122, .122), (L(sh, el, .45), .106, .108),
                      (L(sh, el, .8), .096, .1), (L(el, wr, .05), .1, .104), (L(el, wr, .35), .089, .093),
                      (L(el, wr, .66), .078, .081), (L(el, wr, .82), .073, .076)]
            parts.append(self.sided(loft([ring(c, Y, Z, a * sleeves, b * sleeves, 18, 2.2) for c, a, b in sleeve]), side))
        v, f = weld(parts, 0.013, 14)
        # broad drape in the geometry, fine folds come from the normal map
        x, y, z = v.T
        r = np.abs(x)
        arm = smoothstep(0.24, 0.32, r)
        hem = (1 - arm) * smoothstep(hip + 0.22, hip - 0.12, z)
        a = np.arctan2(y, x)
        d = hem * 0.012 * (np.sin(a * 7 + phase + 1.3 * np.sin(a * 2 + phase)) + 0.5 * np.sin(a * 13 + z * 9))
        d += (1 - arm) * 0.004 * np.sin(z * 34 + phase + 3 * np.sin(x * 9) + 5 * y)
        around = np.arctan2(z - sh[2], y)
        d += arm * 0.004 * np.sin(r * 62 + phase + 2.2 * np.sin(around * 2))
        # cloth gathers in deep rings where the elbow bends and above the glove
        bend = np.exp(-((r - el[0]) / 0.065) ** 2) * (0.6 - 0.4 * np.sin(around)) + 0.6 * np.exp(-((r - wr[0] + 0.09) / 0.05) ** 2)
        d += arm * 0.007 * bend * np.sin(r * 118 + 1.6 * np.sin(around + phase))
        # pull lines from the armpit across chest and back, and the belly that
        # hangs over the pants
        pit = np.hypot(r - 0.25, z - (top - 0.16))
        d += (1 - arm) * 0.006 * np.exp(-(pit / 0.13) ** 2) * np.sin(np.arctan2(z - top + 0.16, r - 0.25) * 9 + phase)
        d += (1 - arm) * 0.009 * np.exp(-((z - hip - 0.03) / 0.05) ** 2) * (0.6 + 0.4 * np.sin(a * 4 + phase))
        normal = np.stack([x * (1 - arm), y, (z - sh[2]) * arm], 1)
        normal /= np.linalg.norm(normal, axis=1, keepdims=True) + 1e-9
        v = v + normal * d[:, None]

        def uv(p, n):
            u = 0.5 + p[:, 0] / (2 * JERSEY_W)
            t = np.clip((p[:, 2] - JERSEY_Z0) / (JERSEY_Z1 - JERSEY_Z0), 0.004, 0.996)
            front = n[:, 1] < 0
            # the back panel is mirrored so its lettering reads from behind
            return np.stack([np.where(front, u, 1 - u), np.where(front, 0.5 + t / 2, t / 2)], 1)

        self.add((v, f), 5200, uv=uv, mat='jersey', weights='cloth', angle=180, choice=choice)
        if choice:
            return
        collar = [(math.sin(t) * 0.079, cy + 0.008 - math.cos(t) * 0.076, top + 0.102 - 0.014 * math.cos(t)) for t in np.linspace(0, 2 * math.pi, 19)]
        self.add(tube(collar, 0.011, 6), 200, 'accent', 'Spine2')
        self.add(loft([ring((0, cy + 0.012, top + h), X, Y, q, q, 16, 2) for h, q in ((0.06, 0.074), (0.112, 0.07))]), 60, 'dark', 'Spine2')

    # ---- pants
    def pants(self):
        k = 1.15 if self.goalie else 1.0
        hip, up, kn = self.J('Hips'), self.J('LeftUpLeg'), self.J('LeftLeg')
        X, Y = np.array([1, 0, 0.0]), np.array([0, 1.0, 0])
        parts = [loft([ring((0, 0.012, hip[2] + dz), X, Y, a * k, b * k, 24, 2.7)
                       for dz, a, b in ((0.1, .19, .14), (0.0, .222, .172), (-0.1, .232, .182), (-0.17, .19, .16))])]
        for side in (1, -1):
            rows = []
            for t, a, b in ((-0.1, .118, .158), (0.2, .13, .164), (0.5, .13, .156), (0.76, .122, .142), (0.84, .116, .134)):
                c = up + (kn - up) * t
                rows.append(ring((c[0] + 0.014, c[1] + 0.004, c[2]), X, Y, a * k, b * k, 18, 2.6))
            parts.append(self.sided(loft(rows), side))
        self.add(weld(parts, 0.013, 7), 1700, 'pants', weights='cloth', angle=180)
        for side in (1, -1):
            rows = []
            for t in (0.0, 0.32, 0.66):
                c = up + (kn - up) * t
                rows.append((c[0] + 0.143 * k, c[1] + 0.004, c[2]))
            self.add(self.sided(tube(rows, 0.02, 6, 1.0, up=(0, 1, 0)), side), 60, 'accent', ('Left' if side == 1 else 'Right') + 'UpLeg')

    # ---- socks over shin pads, or goalie leg pads
    def leg(self, side):
        name = 'Left' if side == 1 else 'Right'
        kn, an = self.J('LeftLeg'), self.J('LeftFoot')
        X, Y = np.array([1, 0, 0.0]), np.array([0, 1.0, 0])
        up = self.J('LeftUpLeg')
        rows = []
        for t, a, b, y in ((-0.3, .08, .09, 0), (-0.12, .084, .098, -.008), (0.0, .084, .106, -.018), (0.12, .077, .097, -.012),
                           (0.35, .077, .098, -.002), (0.62, .066, .084, -.002), (0.84, .055, .066, -.002), (0.95, .052, .06, .002)):
            c = kn + (an - kn) * t if t >= 0 else kn + (up - kn) * -t
            rows.append(ring((c[0], c[1] + y, c[2]), X, Y, a, b, 16, 2.2))
        top, bottom = rows[0][:, 2].mean(), rows[-1][:, 2].mean()
        self.add(self.sided(loft(rows), side), 560, uv=sock_uv(bottom, top), weights='cloth', angle=60)
        if not self.goalie:
            return
        # Tall pads: a rolled outer edge, knee break and stacked face panels
        bone = name + 'Leg'
        cx, cy = (kn[0] + an[0]) / 2 + 0.022, min(kn[1], an[1]) - 0.125
        z0, z1 = 0.035, kn[2] + 0.235
        rows = []
        for t in np.linspace(0, 1, 11):
            z = z0 + (z1 - z0) * t
            w = 0.142 - 0.012 * abs(t - 0.5) - 0.022 * smoothstep(0.86, 1, t)
            y = cy + 0.1 * smoothstep(0.3, 0.0, t) * -1.1 + 0.03 * smoothstep(0.62, 1, t)
            rows.append(ring((cx, y, z), X, Y, w, 0.042 + 0.006 * math.sin(t * math.pi), 20, 4.5))
        self.add(self.sided(loft(rows), side), 460, 'pad', bone, angle=50)
        for t, h, sw in ((0.17, 0.085, 'accent'), (0.40, 0.03, 'jersey'), (0.455, 0.03, 'accent'), (0.80, 0.075, 'jersey')):
            z = z0 + (z1 - z0) * t
            y = cy + 0.1 * smoothstep(0.3, 0.0, t) * -1.1 + 0.03 * smoothstep(0.62, 1, t)
            self.add(self.sided(box((cx, y - 0.012, z), (0.262, 0.078, h), r=0.3), side), 110, sw, bone)
        for t in (0.53, 0.61, 0.69):
            z = z0 + (z1 - z0) * t
            self.add(self.sided(tube([(cx - 0.12, cy - 0.036, z), (cx, cy - 0.045, z), (cx + 0.12, cy - 0.036, z)], 0.024, 8, 0.75), side), 90, 'pad', bone)
        edge = [(cx + 0.137, cy - 0.028, z0 + (z1 - z0) * t) for t in (0.08, 0.5, 0.94)]
        self.add(self.sided(tube(edge, 0.017, 6), side), 40, 'accent', bone)
        for t in (0.3, 0.58):
            z = z0 + (z1 - z0) * t
            strap = [(cx + math.cos(a) * 0.1, cy + 0.10 + math.sin(a) * 0.1, z) for a in np.linspace(-0.5, math.pi + 0.5, 9)]
            self.add(self.sided(tube(strap, 0.01, 5), side), 60, 'dark', bone, only=(0, 1))

    # ---- skates
    def skate(self, side):
        bone = ('Left' if side == 1 else 'Right') + 'Foot'
        an = self.J('LeftFoot')
        foot = self.v[[i for i in self.body if self.v[i, 2] < SKATE + 0.05 and self.v[i, 0] > 0]]
        heel, toe = foot[:, 1].max() + 0.012, foot[:, 1].min() - 0.014
        cx = foot[:, 0].mean()
        X, Y, Z = np.eye(3)
        length = heel - toe
        lower = []
        for t, w, h in ((0.0, .026, .07), (0.05, .036, .095), (0.25, .038, .105), (0.5, .042, .083), (0.72, .048, .066), (0.9, .044, .058), (0.97, .034, .047), (1, .02, .03)):
            lower.append(ring((cx, heel - length * t, SKATE - 0.006 + h / 2), X, Z, w, h / 2, 14, 2.6))
        shaft = [ring((an[0], an[1] + y, z), X, Y, a, b, 14, 2.3) for z, a, b, y in (
            (SKATE + 0.03, .04, .062, .0), (an[2] + 0.03, .043, .056, .006), (an[2] + 0.10, .049, .06, .01), (an[2] + 0.135, .051, .064, .012))]
        self.add(self.sided(weld([loft(lower), loft(shaft)], 0.0085, 4), side), 620, 'boot', bone, angle=60)
        cap = [ring((cx, heel - length * t, SKATE + 0.0 + h / 2), X, Z, w, h / 2, 14, 2.8) for t, w, h in ((0.74, .0495, .064), (0.9, .0465, .06), (0.98, .035, .048), (1.012, .018, .028))]
        self.add(self.sided(loft(cap), side), 130, 'rubber', bone)
        tongue = tube([(an[0], an[1] - 0.052, an[2] + 0.02), (an[0], an[1] - 0.062, an[2] + 0.1), (an[0], an[1] - 0.076, an[2] + 0.165)], (0.03, 0.036, 0.036), 8, 0.35, up=(1, 0, 0))
        self.add(self.sided(tongue, side), 70, 'glove', bone, only=(0, 1))
        laces = []
        for k in range(6):
            t = k / 5
            y, z = an[1] - 0.105 + 0.045 * t, SKATE + 0.088 + 0.1 * t
            laces.append(tube([(an[0] - 0.026, y + 0.012, z), (an[0], y - 0.004, z + 0.007), (an[0] + 0.026, y + 0.012, z)], 0.0036, 4))
        self.add(self.sided(join(laces), side), 100, 'lace', bone, only=(0,))
        holder = [box((cx, heel - length * t, 0.046), (0.022, 0.07, 0.05)) for t in (0.2, 0.76)]
        holder.append(box((cx, heel - length * 0.48, 0.028), (0.014, length * 0.93, 0.018)))
        holder.append(box((cx, heel - length * 0.48, SKATE - 0.004), (0.066, length * 0.9, 0.01)))
        self.add(self.sided(join(holder), side), 200, 'white', bone)
        run = [heel + 0.004 - (length + 0.004) * t for t in np.linspace(0, 1, 9)]
        low = [0.012, 0.003, 0.0006, 0, 0, 0, 0.0006, 0.004, 0.014]
        steel = loft([ring((cx, y, (z + 0.023) / 2), X, Z, 0.0022, (0.023 - z) / 2, 6, 6) for y, z in zip(run, low)])
        self.add(self.sided(steel, side), 96, 'steel', bone)

    # ---- gloves curled around a shaft; blocker and catcher for goalies
    def grip(self, side):
        """Centre and direction of the held shaft for the character's hand."""
        wr = self.J('LeftHand')
        c = wr + np.array([0.082, 0.0, -0.036])
        return (c * [side, 1, 1], np.array([0, -1.0, 0]))

    def glove(self, side):
        bone = ('Left' if side == 1 else 'Right') + 'Hand'
        o = self.J('LeftHand')
        X, Y, Z = np.eye(3)
        P = lambda a, t, p: o + np.array([a, -t, -p])  # along hand, thumb side, palm side
        s = lambda g: self.sided(g, side)
        cuff = loft([ring(P(a, 0, 0.0), Y, Z, w, h, 16, 2.6) for a, w, h in ((-0.105, .068, .062), (-0.09, .07, .064), (-0.03, .058, .05), (0.012, .05, .037))])
        self.add(s(cuff), 170, 'glove', bone)
        self.add(s(loft([ring(P(a, 0, 0.0), Y, Z, w, h, 16, 2.6) for a, w, h in ((-0.088, .072, .066), (-0.064, .068, .062))])), 80, 'accent', bone)
        palm = loft([ring(P(a, 0, p), Y, Z, w, h, 14, 3) for a, w, h, p in ((0.0, .046, .03, 0), (0.03, .051, .03, .002), (0.08, .053, .026, .004), (0.105, .049, .02, .008))])
        self.add(s(palm), 130, 'dark', bone)
        if self.goalie and side == 1:
            # catching glove: deep pocket facing forward
            rows = []
            for t in np.linspace(0, 1, 9):
                r = 0.128 * math.sin(0.35 + t * (math.pi - 0.5)) ** 0.7
                rows.append(ring(P(-0.02 + 0.27 * t, 0.01, 0.035 + 0.03 * math.sin(t * math.pi)), Y, Z, r, 0.036, 18, 2.6))
            self.add(s(loft(rows)), 420, 'pad', bone, angle=60)
            rim = [P(0.12 + math.cos(a) * 0.125, 0.01 + math.sin(a) * 0.118, 0.075) for a in np.linspace(0, 2 * math.pi, 17)]
            self.add(s(tube(rim, 0.017, 6)), 190, 'accent', bone)
            self.add(s(loft([ring(P(a, 0, 0.03), Y, Z, .078, .05, 14, 4) for a in (-0.15, -0.03)])), 60, 'jersey', bone)
            return
        rolls = [tube([P(a, -0.045, -h), P(a, 0, -h - 0.008), P(a, 0.045, -h)], r, 8) for a, h, r in ((0.012, .03, .019), (0.044, .03, .019), (0.076, .026, .018))]
        self.add(s(join(rolls)), 250, 'glove', bone)
        fingers = []
        for k, t in enumerate((-0.037, -0.0125, 0.0125, 0.037)):
            g = 0.95 if k in (0, 3) else 1.03
            fingers.append(tube([P(0.095, t, 0.0), P(0.122 * g, t, 0.018), P(0.128 * g, t, 0.045), P(0.106 * g, t, 0.068), P(0.074, t, 0.066)],
                                (0.0145, 0.0155, 0.0155, 0.0145, 0.012), 8, up=(0, 1, 0)))
        self.add(s(join(fingers)), 420, 'glove', bone)
        thumb = tube([P(0.02, 0.04, 0.018), P(0.058, 0.058, 0.044), P(0.088, 0.045, 0.071), P(0.108, 0.02, 0.079)], (0.02, 0.0205, 0.018, 0.013), 8)
        self.add(s(thumb), 110, 'glove', bone)
        if self.goalie:
            # blocker board on the back of the stick hand
            self.add(s(box(P(0.0, 0, -0.062), (0.37, 0.205, 0.042), r=0.45)), 130, 'pad', bone)
            for a, sw in ((-0.12, 'jersey'), (0.12, 'accent')):
                self.add(s(box(P(a, 0, -0.066), (0.05, 0.209, 0.042), r=0.3)), 90, sw, bone)

    # ---------------------------------------------------------------- output
    def weight_table(self, v, mode):
        """Nearest-surface skin weights, relaxed over the mesh for cloth."""
        w = self.w
        if mode == 'body':
            keep = [i for i in self.body if w[i].sum() > 0]
        else:
            col = [self.names.index(n) for n in self.names if n in ('Head', 'Neck', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot')]
            keep = [i for i in self.body if w[i].sum() > 0 and w[i, col].sum() < 0.35]
        kd = KDTree(len(keep))
        for k, i in enumerate(keep):
            kd.insert(self.v[i], k)
        kd.balance()
        out = np.zeros((len(v), w.shape[1]))
        for k, p in enumerate(v):
            for _, j, d in kd.find_n(p, 1 if mode == 'body' else 6):
                out[k] += w[keep[j]] / (d + 0.004)
        if mode == 'cloth':
            col = [self.names.index(n) for n in ('Head', 'Neck', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot')]
            out[:, col] = 0
        return out / out.sum(1, keepdims=True)

    def relax(self, w, v, f, rounds):
        e = np.array(sorted({tuple(sorted((q[i], q[(i + 1) % len(q)]))) for q in f for i in range(len(q))}))
        deg = np.bincount(e.ravel(), minlength=len(v))[:, None]
        for _ in range(rounds):
            s = np.zeros_like(w)
            np.add.at(s, e[:, 0], w[e[:, 1]])
            np.add.at(s, e[:, 1], w[e[:, 0]])
            w = np.where(deg > 0, 0.5 * w + 0.5 * s / np.maximum(deg, 1), w)
        return w

    def export(self, name):
        arm = self.armature(name)
        occluder = None
        report = {}
        for level, scale in enumerate(LEVELS):
            built = {}
            for part in self.parts:
                if part.only and level not in part.only:
                    continue
                v, f = decimate(part.v, part.f, max(8, int(part.budget * scale)))
                if part.bone:
                    w = np.zeros((len(v), len(self.names)))
                    w[:, self.names.index(part.bone)] = 1
                else:
                    w = self.weight_table(v, part.weights)
                    if part.weights == 'cloth':
                        if part.mat == 'jersey':
                            # the hem hangs from the hips and only partly follows a thigh
                            for s in ('Left', 'Right'):
                                k = self.names.index(s + 'UpLeg')
                                w[:, self.names.index('Hips')] += w[:, k] * 0.6
                                w[:, k] *= 0.4
                        w = self.relax(w, v, f, (12, 5, 2)[level])
                # far away every skater has the first head and helmet
                if level == 2 and part.choice not in ('', 'head0', 'helmet0'):
                    continue
                built.setdefault(part.mat if level == 2 and part.mat == 'kit' else part.choice or part.mat, []).append((part, v, f, w))
            if occluder is None:
                solid = [(v, f) for m, rows in built.items() if m in ('kit', 'jersey', 'head0', 'helmet0') for _, v, f, _ in rows]
                ov, of = join(solid)
                occluder = BVHTree.FromPolygons(ov.tolist(), of)
            for mat, rows in built.items():
                report[f'L{level}_{mat}'] = self.emit(f'L{level}_{mat}', rows[0][0].mat, rows, arm, occluder)
        self.finish(name, arm)
        print('TRIANGLES', name, json.dumps(report), 'LOD0', sum(n for k, n in report.items() if k.startswith('L0')))

    def emit(self, name, mat, rows, arm, occluder):
        v, f = join([(r[1], r[2]) for r in rows])
        w = np.concatenate([r[3] for r in rows])
        m = to_mesh(v, f, name)
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        m.materials.append(material(mat))
        # smooth shading with sharp creases per part
        sharp = np.zeros(len(m.edges), bool)
        normals = np.empty(len(m.polygons) * 3)
        m.polygons.foreach_get('normal', normals)
        normals = normals.reshape(-1, 3)
        limit = np.concatenate([np.full(len(r[1]), math.cos(math.radians(r[0].angle))) for r in rows])
        faces_of = {}
        for p in m.polygons:
            for k in p.edge_keys:
                faces_of.setdefault(k, []).append(p.index)
        for e in m.edges:
            fs = faces_of.get(e.key, [])
            sharp[e.index] = len(fs) == 2 and normals[fs[0]] @ normals[fs[1]] < limit[e.vertices[0]]
        m.attributes.new('sharp_edge', 'BOOLEAN', 'EDGE').data.foreach_set('value', sharp)
        # UVs per loop
        uv = np.empty((len(m.loops), 2))
        loop, first = 0, 0
        vert = np.empty(len(m.loops), int)
        m.loops.foreach_get('vertex_index', vert)
        face_of_loop = np.repeat(np.arange(len(m.polygons)), [p.loop_total for p in m.polygons])
        for part, pv, pf, _ in rows:
            n = sum(len(q) for q in pf)
            sl = slice(loop, loop + n)
            uv[sl] = part.uv(v[vert[sl]], normals[face_of_loop[sl]]) if part.uv else swatch_uv(part.swatch)
            loop += n
        m.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel())
        self.occlusion(m, occluder)
        for k, bone in enumerate(self.names):
            ix = np.nonzero(w[:, k] > 0.01)[0]
            if len(ix):
                g = o.vertex_groups.new(name='mixamorig:' + bone)
                for i in ix:
                    g.add([int(i)], float(w[i, k]), 'REPLACE')
        o.parent = arm
        o.modifiers.new('Armature', 'ARMATURE').object = arm
        return tris(f)

    def occlusion(self, m, tree):
        """Ambient occlusion in vertex colour, ray cast in the rest pose."""
        rng = np.random.default_rng(4)
        d = rng.normal(size=(28, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        out = np.ones((len(m.vertices), 4), np.float32)
        for vert in m.vertices:
            n = np.array(vert.normal)
            rays = np.where((d @ n)[:, None] < 0, -d, d)
            start = Vector(np.array(vert.co) + n * 0.006)
            weight = hit = 0.0
            for r in rays:
                c = r @ n
                weight += c
                got = tree.ray_cast(start, Vector(r), 0.22)
                if got[0] is not None:
                    hit += c * (1 - got[3] / 0.22) ** 0.5
            out[vert.index, :3] = 1 - 0.72 * hit / weight
        a = m.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', out.ravel())
        m.color_attributes.active_color = a
        m.color_attributes.render_color_index = 0

    def armature(self, name):
        data = bpy.data.armatures.new(name + 'Rig')
        arm = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode='EDIT')
        for n, b in self.bones.items():
            e = data.edit_bones.new('mixamorig:' + n)
            e.head, e.tail = b['head'], b['tail']
        for n, b in self.bones.items():
            if b['parent'] in self.bones:
                data.edit_bones['mixamorig:' + n].parent = data.edit_bones['mixamorig:' + b['parent']]
        # sockets read by the stick solver: bone direction is the shaft axis
        for side, n in ((1, 'Left'), (-1, 'Right')):
            c, d = self.grip(side)
            e = data.edit_bones.new('grip' + n)
            e.head, e.tail = c, c + d * 0.05
            e.parent = data.edit_bones[f'mixamorig:{n}Hand']
        bpy.ops.object.mode_set(mode='OBJECT')
        return arm

    def finish(self, name, arm):
        OUT.mkdir(parents=True, exist_ok=True)
        bpy.ops.object.select_all(action='DESELECT')
        for o in [arm, *arm.children]:
            o.select_set(True)
        save(name)


# ---------------------------------------------------------------- sticks
def stick(goalie):
    """Heel at the origin, shaft along +Z, blade toward -Y at a 45 degree lie."""
    X, Y, Z = np.eye(3)
    d = np.array([0, -math.sin(math.radians(45)), -math.cos(math.radians(45))])
    up = np.array([0, -d[2], d[1]]) * -1
    up = up if up[2] > 0 else -up
    parts = []
    reach, tall = (0.36, 0.088) if goalie else (0.3, 0.07)
    rows = []
    for t in np.linspace(-0.04, 1, 10):
        h = tall * (0.72 + 0.28 * smoothstep(0, 0.4, t)) * (1 - 0.55 * smoothstep(0.86, 1.02, t))
        bend = 0.022 * max(t, 0) ** 2
        rows.append(ring(d * reach * t + up * h / 2 + X * bend, X, up, 0.0065, h / 2, 10, 4))
    parts.append(Part(loft(rows), 200, 'pad' if goalie else 'tape', angle=50))
    if goalie:
        parts.append(Part(box((0, 0.0, 0.33), (0.024, 0.085, 0.62), r=0.4), 80, 'pad'))
        parts.append(Part(box((0, 0.0, 0.42), (0.0255, 0.087, 0.16), r=0.2), 80, 'accent'))
        parts.append(Part(box((0, 0.0, 0.98), (0.021, 0.029, 0.72), r=0.4), 60, 'shaft'))
        parts.append(Part(box((0, 0.0, 1.31), (0.029, 0.037, 0.09), r=0.4), 60, 'tape'))
    else:
        parts.append(Part(box((0, 0.004, 0.72), (0.021, 0.029, 1.42), r=0.4), 80, 'shaft'))
        parts.append(Part(box((0, 0.004, 0.36), (0.0225, 0.0305, 0.2), r=0.2), 60, 'accent'))
        parts.append(Part(box((0, 0.004, 1.35), (0.026, 0.034, 0.17), r=0.4), 60, 'tape'))
    return parts


def build_sticks():
    objs = []
    for name, goalie in (('stick', False), ('goalieStick', True)):
        rows = []
        for p in stick(goalie):
            v, f = decimate(p.v, p.f, p.budget)
            rows.append((p, v, f))
        v, f = join([(r[1], r[2]) for r in rows])
        m = to_mesh(v, f, name)
        m.materials.append(material('kit'))
        uv = np.concatenate([np.tile(swatch_uv(p.swatch), (sum(map(len, q)), 1)) for p, _, q in rows])
        m.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel())
        a = m.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.ones(len(v) * 4, np.float32))
        m.shade_smooth()
        m.set_sharp_from_angle(angle=math.radians(40))
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        objs.append(o)
        print('TRIANGLES', name, tris(f))
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    save('sticks')


# ---------------------------------------------------------------- files
COLORS = dict(jersey=(0.03, 0.12, 0.42, 1), kit=(0.5, 0.5, 0.5, 1), glass=(0.8, 0.9, 1, 0.2))


def material(name):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
        m.diffuse_color = COLORS[name]
        m.use_backface_culling = name != 'glass'
    return m


def compact(path):
    """Quantise vertex data (KHR_mesh_quantization) and drop unused attributes."""
    raw = path.read_bytes()
    size = int.from_bytes(raw[12:16], 'little')
    doc, blob = json.loads(raw[20:20 + size]), raw[28 + size:]
    kinds = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    width = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
    views, access, out = [], [], bytearray()

    def read(i):
        a = doc['accessors'][i]
        bv = doc['bufferViews'][a['bufferView']]
        n = width[a['type']]
        t = np.dtype(kinds[a['componentType']])
        start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        return a, np.frombuffer(blob, t, a['count'] * n, start).reshape(-1, n)

    def put(i, arr, target=None, pad=0, **extra):
        a, _ = read(i)
        while len(out) % 4:
            out.append(0)
        arr = np.pad(arr, ((0, 0), (0, pad)))
        code = {np.dtype(np.int8): 5120, **{np.dtype(t): c for c, t in kinds.items()}}[arr.dtype]
        view = dict(buffer=0, byteOffset=len(out), byteLength=arr.nbytes)
        if target:
            view['target'] = target
        if pad:
            view['byteStride'] = arr.shape[1] * arr.itemsize
        views.append(view)
        out.extend(arr.tobytes())
        new = dict(bufferView=len(views) - 1, componentType=code, count=len(arr), type=a['type'], **extra)
        for k in ('min', 'max'):
            if k in a and arr.dtype == np.float32:
                new[k] = a[k]
        access.append(new)
        return len(access) - 1

    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            at = {}
            for key, i in prim['attributes'].items():
                a, arr = read(i)
                if key == 'NORMAL':
                    at[key] = put(i, np.round(arr * 127).astype(np.int8), 34962, 1, normalized=True)
                elif key == 'COLOR_0':
                    top = 1 if arr.dtype == np.float32 else np.iinfo(arr.dtype).max
                    rgb = np.round(arr / top * 255).astype(np.uint8)
                    at[key] = put(i, rgb, 34962, 4 - rgb.shape[1], normalized=True)
                elif key == 'WEIGHTS_0':
                    top = 1 if arr.dtype == np.float32 else np.iinfo(arr.dtype).max
                    q = np.round(arr / top * 255).astype(int)
                    q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
                    at[key] = put(i, q.astype(np.uint8), 34962, normalized=True)
                elif key == 'JOINTS_0':
                    at[key] = put(i, arr.astype(np.uint8), 34962)
                elif key in ('POSITION', 'TEXCOORD_0'):
                    at[key] = put(i, arr, 34962)
            prim['attributes'] = at
            _, ix = read(prim['indices'])
            prim['indices'] = put(prim['indices'], ix.astype(np.uint16 if ix.max() < 65535 else np.uint32), 34963)
    for skin in doc.get('skins', []):
        skin['inverseBindMatrices'] = put(skin['inverseBindMatrices'], read(skin['inverseBindMatrices'])[1])
    doc.update(bufferViews=views, accessors=access, buffers=[dict(byteLength=len(out))])
    for k in ('extensionsUsed', 'extensionsRequired'):
        doc[k] = sorted({*doc.get(k, []), 'KHR_mesh_quantization'})
    doc['asset']['copyright'] = 'CC0 MakeHuman body; hockey equipment generated by blender/build_players.py'
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    out.extend(b'\0' * (-len(out) % 4))
    total = 28 + len(text) + len(out)
    path.write_bytes(b'glTF' + (2).to_bytes(4, 'little') + total.to_bytes(4, 'little')
                     + len(text).to_bytes(4, 'little') + b'JSON' + text + len(out).to_bytes(4, 'little') + b'BIN\0' + out)
    print('ATTRIBUTES', [(m['name'], [access[p['attributes']['POSITION']]['count'] for p in m['primitives']]) for m in doc['meshes']])


def save(name):
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / f'{name}.glb'), export_format='GLB', use_selection=True, export_animations=False,
        export_yup=True, export_normals=True, export_tangents=False, export_vertex_color='ACTIVE',
        export_all_vertex_colors=False, export_skins=True, export_def_bones=False, export_apply=False,
        export_materials='EXPORT', export_extras=False)
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / f'{name}.blend'))
    compact(OUT / f'{name}.glb')
    print('WROTE', OUT / f'{name}.glb', (OUT / f'{name}.glb').stat().st_size)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for target in args or ['sticks', 'skater', 'goalie']:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        if target == 'sticks':
            build_sticks()
        else:
            p = Player(target == 'goalie')
            print('EYE', p.eye.round(4).tolist(), 'JOINTS', {k: p.J(k).round(3).tolist() for k in ('LeftArm', 'LeftHand', 'Hips', 'LeftLeg', 'LeftFoot')})
            p.export(target)


if __name__ == '__main__':
    main()
