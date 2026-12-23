"""Download the CC0 MakeHuman body data used by build_players.py and build_arena.py.

Only data files are extracted from the MPFB archive (base mesh, morph targets,
Mixamo-named rig and weights). No add-on code is installed or run.
Usage: python3 blender/fetch_source.py [already-downloaded.zip]
"""
import hashlib, io, sys, urllib.request, zipfile
from pathlib import Path

SHA = 'c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad'
URL = f'https://extensions.blender.org/download/sha256:{SHA}/add-on-mpfb-v2.0.18.zip'
T = 'data/targets/macrodetails/'
H = 'data/targets/'
FILES = [
    'data/3dobjs/base.obj',
    'data/rigs/standard/rig.mixamo.json',
    'data/rigs/standard/weights.mixamo.json',
    T + 'caucasian-male-young.target.gz',
    T + 'universal-male-young-averagemuscle-averageweight.target.gz',
    T + 'universal-male-young-maxmuscle-averageweight.target.gz',
    T + 'caucasian-female-young.target.gz',
    T + 'universal-female-young-averagemuscle-averageweight.target.gz',
    # face shapes of the skaters
    T + 'african-male-young.target.gz',
    T + 'asian-male-young.target.gz',
    *(H + f'head/head-{n}.target.gz' for n in ('square', 'oval', 'round', 'triangular', 'rectangular', 'fat-incr')),
    *(H + f'nose/nose-{n}.target.gz' for n in ('hump-incr', 'width2-incr', 'point-up', 'curve-concave', 'scale-vert-incr', 'volume-incr')),
    *(H + f'chin/chin-{n}.target.gz' for n in ('width-incr', 'prominent-incr', 'height-incr', 'cleft-incr', 'height-decr')),
    *(H + f'mouth/mouth-{n}.target.gz' for n in ('scale-horiz-incr', 'lowerlip-volume-incr')),
    *(H + f'cheek/{s}-cheek-{n}.target.gz' for s in 'lr' for n in ('bones-incr', 'volume-incr', 'volume-decr')),
]
out = Path(__file__).parent / 'source'
blob = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urllib.request.urlopen(URL, timeout=120).read()
if hashlib.sha256(blob).hexdigest() != SHA:
    raise SystemExit('MPFB archive hash mismatch')
out.mkdir(exist_ok=True)
with zipfile.ZipFile(io.BytesIO(blob)) as z:
    for name in FILES:
        (out / Path(name).name).write_bytes(z.read(name))
print('extracted', len(FILES), 'files to', out)
