import base64, gzip, io, os, subprocess, urllib.request

# Apply the code changes for the welcome card.
diff = gzip.decompress(base64.b64decode(
    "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"
))
open('/tmp/round5.diff', 'wb').write(diff)
subprocess.run(['git', 'apply', '/tmp/round5.diff'], check=True)

# Banner image: download the generated Blox Fruits banner and store it as JPEG.
subprocess.run(['python3', '-m', 'pip', 'install', '--quiet', 'pillow'], check=True)
req = urllib.request.Request(
    'https://www.codebuff.com/api/v1/generate-image/be579ea6-81be-405c-85cf-9b9e5eb6c016.jpg',
    headers={'User-Agent': 'curl/8'},
)
data = urllib.request.urlopen(req, timeout=120).read()
from PIL import Image
os.makedirs('assets/welcome', exist_ok=True)
image = Image.open(io.BytesIO(data)).convert('RGB')
buf = io.BytesIO()
image.save(buf, 'JPEG', quality=88, optimize=True, progressive=True)
open('assets/welcome/welcome-banner.jpg', 'wb').write(buf.getvalue())

files = [
    'assets/welcome/welcome-banner.jpg',
    'db/schema.sql',
    'scripts/seed-welcome.js',
    'src/commands/welcome.js',
    'src/dashboard/server.js',
    'src/dashboard/views-modules.js',
    'src/lib/db.js',
    'src/lib/store.js',
]
subprocess.run(['git', 'config', 'user.name', 'github-actions[bot]'], check=True)
subprocess.run(['git', 'config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'], check=True)
subprocess.run(['git', 'add', *files], check=True)
subprocess.run(['git', 'commit', '-m', 'Add ocean-blue welcome card for The Radcat Pirates in #welcome'], check=True)
subprocess.run(['git', 'rm', '-q', '.github/round5-patch.py', '.github/workflows/apply-round5.yml'], check=True)
subprocess.run(['git', 'commit', '-m', 'Remove temporary round 5 patch files'], check=True)
subprocess.run(['git', 'push', 'origin', 'HEAD:main'], check=True)
