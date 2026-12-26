import base64, gzip, subprocess, os
DIFF_B64 = """H4sIAArlL2sC/70XyXLbNvSur3iddEakRUGLFduN69hO7c7kkB7so0ZTQwQkoQaXEmBkNcm/9wEgzUVSrbidXrS8fX8PTCwW0O8vhQY6UGEmUq0G4YqHj30W9WmaShFSLZJYkT8UzF8k6YiY8Segi8lwOD4hZDgZnw5/OoPRcHgymXT6/f4Bejq9Xu8QXVdX0B9PzoLRMfSKbwSFiNWgNF0srmO15pmCC5h2GvA0RRhdU3Q7y+PrSq7XtQTdoCHAP2+w3/HPgq9RQmZ/3BsYUTzWhGqvPzLUVCmeaZI8ejWOAJz0gg/SBCUKBYYVdAJvLLbhZheF9Qth/M+cyro8EnGl6JKTMInSJEYpajqc1f4RyeOlXgUwRtV1pSuqYAzzXOtCR+/f65js0DGp6yiDwjhPb62eDgB8l66Ipp7nRPpw8b6QThjVlIS50kn0u2B+0OkDTB8YUqfvaBjyVL/78UuZeSLYt4cACjTj8aaNnFkBpTOFB0AzDtdWGNCYwQ0ywlroFegVh1rOQLBu0Ol9hwWhFDHfi3fsGacqiV8SsptqZs3Z70+Azlj2oHTQ+nVnhRXOWnwdjj5CrTirpP5nCZV0zqUfwLTrrMKm7Jqod2e1gv3f9NoAmJ/bIaoRNMCz1ty4jeac4dioW5rSjUwoI9zgrJXGhqpZIqrDlVexEy20xETFmMk7vrx9Sr0HO4CgNsXgTasC/Fr71VrcSVwILlnVx6Nh1cjWKlCrZI31IiXisBzsSDQNbefv2Tg4xfFrvxDQMNuV7r1zN5WbAAZ3ieSGSCxjzgbPmnhmBqFOJIP1SoQryAzdmqpWIFj0MZ4nT8WgxYzGGvOJcrdiQI6QG5wF6OTRfZ6mSabBEg4Uai56FmfvzSdQdKNsJ7sJXe/nupyq442B3SrBnAlEOysudg21dgJqDHvLtCwHwoSic8lZADrLMfvdehOXSNy6GuNojMNxIBTavr0+DlI72qfWTMuiV0y+WppdkLbXyUE6j/fplBTDe4DOZqHUdTZ7C0eGuywwPlg412Vm5xv4+QrPlveD1iLLeJhkTG0F9pUK93TAtq6Spio123HH47em48zXWXXvhBlfu4Ib/eNh4qhNHj+4kF4Usf2InZTR0B5Bzd1oRGNjjdwkadexu6JWuCUkv4lqDfhLmVuv0ubvqyTHz7rN26liJFHCqCz5kpTHLkZu4YHFbhd7m791KLSPgIajpS7LCI+4ZtSuTV8r9lcZ3GuOt5cMro99Zzs52krR4abXyuE+n0eYyFeUQ8VNhHquKs/u1QWVirdpPhm7nvU5QlMW5x3WeI5k4UCK+WD3Q2QvsniC8OMRP5u/JSQcDk8XJ6etJ8h+9uLxsZ/Arr3jiV179gsB/Mkul0Ue25AVCwD79tcsidwrwlvmQmIK3QL14Yu5fhdJBp5LwvSRb9bY/IHt999oxGeQLHD7YCZYQQ4gFuD9oPkTxjEOZY6jxSv4fN9kU4vYBNLSOrl2k+ILiBDiTLgkBqQuSUjxaXVJPlOZm7+YiK9fYTrzZ3gSxMzzsHezjc1OnGQRleIva5aDkxh/+pUVpdHm1OiXlhqgjzWv8yyGOJfy3FyiO3Dmj7X6m/loMCDobwIulOemDgAA"""
diff = gzip.decompress(base64.b64decode(DIFF_B64))
open('/tmp/fix3.diff','wb').write(diff)
subprocess.run(['git','config','user.email','bot@radcat.pirates'], check=True)
subprocess.run(['git','config','user.name','Radcat Bot'], check=True)
subprocess.run(['git','apply','/tmp/fix3.diff'], check=True)
subprocess.run(['git','add','-A'], check=True)
subprocess.run(['git','commit','-m','Fix staffRoleFromAnswer return value and update dm-application checks for 4 buttons'], check=True)
subprocess.run(['git','push','origin','HEAD:main'], check=True)
# cleanup temp files
subprocess.run(['git','rm','-f','.github/patch_fix.py','.github/workflows/apply-fix.yml'], check=True)
subprocess.run(['git','commit','-m','Remove temporary fix patch files'], check=True)
subprocess.run(['git','push','origin','HEAD:main'], check=True)
print('done')
