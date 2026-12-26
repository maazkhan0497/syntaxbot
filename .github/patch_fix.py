import subprocess, os
subprocess.run(['git','config','user.email','bot@radcat.pirates'], check=True)
subprocess.run(['git','config','user.name','Radcat Bot'], check=True)
# Restore files from a known-good commit (full content)
subprocess.run(['git','checkout','7ef1c58','--','src/lib/dm-applications.js','scripts/check-dm-applications.js'], check=True)
# Apply backward-compat change: old 'deny' button opens reason modal
p = 'src/lib/dm-applications.js'
s = open(p).read()
needle = "      if (isDecline && isReason) return await openReasonModal(interaction, id, false);\n      if (isAccept) return await decideApplication(interaction, id, true);"
addition = "      if (isDecline && isReason) return await openReasonModal(interaction, id, false);\n      // Backward compat: old review posts use the 'deny' button/modal, which asks for a reason.\n      if (id.toLowerCase().includes('deny')) return await openReasonModal(interaction, id, false);\n      if (isAccept) return await decideApplication(interaction, id, true);"
assert needle in s, 'needle not found in dm-applications.js'
s = s.replace(needle, addition)
open(p, 'w').write(s)
# Align check script wording
p2 = 'scripts/check-dm-applications.js'
s2 = open(p2).read()
s2 = s2.replace("assert.match(denyDm, /Crew Application.*was not accepted/s, 'deny DM tells the applicant');",
                "assert.match(denyDm, /Crew Application.*was declined/s, 'deny DM tells the applicant');")
open(p2, 'w').write(s2)
subprocess.run(['git','add','-A'], check=True)
subprocess.run(['git','commit','-m','Restore dm-applications.js full content and apply backward-compat deny modal'], check=True)
subprocess.run(['git','push','origin','HEAD:main'], check=True)
# Cleanup temp files (best effort)
subprocess.run(['git','rm','-f','.github/patch_fix.py','.github/workflows/apply-fix.yml'], check=False)
subprocess.run(['git','commit','-m','Remove temporary fix patch files'], check=False)
subprocess.run(['git','push','origin','HEAD:main'], check=False)
print('done')
