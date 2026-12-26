import base64, gzip, subprocess, os, urllib.request

DIFF_B64 = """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"""
diff = gzip.decompress(base64.b64decode("".join(DIFF_B64.split())))
open("/tmp/app-panel.diff", "wb").write(diff)
subprocess.run(["git", "config", "user.email", "bot@radcat.pirates"], check=True)
subprocess.run(["git", "config", "user.name", "Radcat Bot"], check=True)
subprocess.run(["git", "apply", "/tmp/app-panel.diff"], check=True)
os.makedirs("assets/applications", exist_ok=True)
url = "https://www.codebuff.com/api/v1/generate-image/bd81c4f8-e66e-4f52-9b24-cd8a752468a6.jpg"
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
data = urllib.request.urlopen(req, timeout=60).read()
assert data[:4] == b"\x89PNG", "banner download is not a PNG"
open("assets/applications/application-banner.png", "wb").write(data)
subprocess.run(["git", "add", "-A"], check=True)
subprocess.run(["git", "commit", "-m", "Update applications panel to dark card with one select menu"], check=True)
subprocess.run(["git", "push", "origin", "HEAD:main"], check=True)
subprocess.run(["git", "rm", "-f", ".github/app_patch.py", ".github/workflows/app-panel-patch.yml"], check=False)
subprocess.run(["git", "commit", "-m", "Remove temporary applications panel patch files"], check=False)
subprocess.run(["git", "push", "origin", "HEAD:main"], check=False)
print("done")
