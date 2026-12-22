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
FILES = [
    'data/3dobjs/base.obj',
    'data/rigs/standard/rig.mixamo.json',
    'data/rigs/standard/weights.mixamo.json',
    T + 'caucasian-male-young.target.gz',
    T + 'universal-male-young-averagemuscle-averageweight.target.gz',
    T + 'universal-male-young-maxmuscle-averageweight.target.gz',
    T + 'caucasian-female-young.target.gz',
    T + 'universal-female-young-averagemuscle-averageweight.target.gz',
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
