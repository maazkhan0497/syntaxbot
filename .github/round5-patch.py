import base64, gzip, os, subprocess, urllib.request

# Apply the code changes for the welcome card.
diff = gzip.decompress(base64.b64decode(
    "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"
))
open('/tmp/round5.diff', 'wb').write(diff)
subprocess.run(['git', 'apply', '/tmp/round5.diff'], check=True)

# Banner image: download the generated Blox Fruits banner and store it as PNG.
req = urllib.request.Request(
    'https://www.codebuff.com/api/v1/generate-image/be579ea6-81be-405c-85cf-9b9e5eb6c016.jpg',
    headers={'User-Agent': 'curl/8'},
)
data = urllib.request.urlopen(req, timeout=120).read()
assert data[:8] == b'\x89PNG\r\n\x1a\n', 'banner download was not a PNG'
os.makedirs('assets/welcome', exist_ok=True)
open('assets/welcome/welcome-banner.png', 'wb').write(data)

files = [
    'assets/welcome/welcome-banner.png',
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
