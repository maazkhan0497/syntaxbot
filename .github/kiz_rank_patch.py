import base64, gzip, subprocess, os
DIFF_B64 = """H4sIAEwrMGsC/51U0W6bMBR9z1fcaZUCojhAKJBUWbr2oeuqblXbSdNeWg8b4paYCDtts5R/nw2kgazbw3jBXHzPObo+x4QlCdh2yiTggSjiAeOEPqN7AT87n71qAUGQOMRzEPJjiqMgAddxAt/v2ba909+zLGsX4+gIbC8Y7gdg6ZcXgKpgseIxJEseS5ZzmGPGDRPWPaifLE/REy64cZfRR5pBPMOcq7eglECCWUbJGPbWtCjyYormVAicUnh5gapS3pmHNVLZg56lF4MBfOXUlmxOoYK0l4tX1CQv4PzsB3y+gtOPF2dfTuHTt+MxLHIhXzcLYByuMH9ANaAsVkquVcuNc662PrBfesO10nhOVzCBftV829DcavFj98AfBqORM3SCKAzc0HP9/uEGhyVgpFReUImNLpoJ7yYK0O2bW9Yd3tMly8gZ0bz/JHmrTTUVFJMVSvWXQDGOZxQpKUYX3NyCgB43fsLKQ53WhMp4ttumAHVVHfHkA/Bllpl/k3PSnMmko69NO21Y2/9RM+MNvZpAFPhRGA7dYTh0Ij8cef03VLRxx1WppUufRlfVFDFxQ5/lMRaUTJFhdk4DYLkgWNLvl9dUSsZTsTOGfVhD1xJM2bhLgRiBsj0dUKZ/yxH7lRs6G3VqGE/yJjXa4k00KvfurTsj43hOS+D5E6Q5yBzev/7fSKl3GH/UGSnNuzZ1uVk2ixKqSYNRxbE1pG2udd4Khfk/0bYaqjrj7WjjxaLIH3EGlrpbMnVv5PM55kQ5NGVCFri6bHTcb2ZUpZkomXDJVJ0KVKPVue448z5nvBXqyue3urhN9EEUedFB5LuO543CQIXtN/pIpQJjBQAA"""
diff = gzip.decompress(base64.b64decode(DIFF_B64))
open("/tmp/kiz-rank.diff", "wb").write(diff)
subprocess.run(["git", "config", "user.email", "bot@radcat.pirates"], check=True)
subprocess.run(["git", "config", "user.name", "Radcat Bot"], check=True)
subprocess.run(["git", "apply", "/tmp/kiz-rank.diff"], check=True)
subprocess.run(["git", "add", "src/index.js"], check=True)
subprocess.run(["git", "commit", "-m", "Send KIZ level-up messages to the Rank channel"], check=True)
subprocess.run(["git", "push", "origin", "HEAD:main"], check=True)
subprocess.run(["git", "rm", "-f", ".github/kiz_rank_patch.py", ".github/workflows/kiz-rank-patch.yml"], check=False)
r=subprocess.run(["git", "commit", "-m", "Remove temporary KIZ rank patch files"], check=False)
if r.returncode == 0:
    subprocess.run(["git", "push", "origin", "HEAD:main"], check=False)
print("done")
