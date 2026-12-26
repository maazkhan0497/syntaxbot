import base64, gzip, subprocess

DIFF_B64 = """H4sICKEjMGsCA2NyZXctbmFtZS5kaWZmAK1V227bOBB911cMsAEkWxfn0qRtCu/WcbNAd+vWaAIUhRHUtEg5TCVSJakkhmFg/2H3aT+vX7JDXSwlQQJ00TyEImd4hnNmzpjyJIEwXHIDZKBVPEj5YkCzkOR5ymNiuBQ6utKweMLocEHZLVBGKU1IFL1IDg6T3Zewt7t79OyZE4bhk9iO7/tP479+DeH+i6Ng7wD8esUjdptLZSBGJwOj6fTd2/Ho/O2H91/OTt+djs+/fJja3RkMYeYAwBpSsmDpMbhjxW5g1MZwA7gmacHQFKMJtyyTVxy33//9G3eU6Vjx3Lri2R+SC5CFApkkPOYkhYOJDyeyEGYFJ6m8hd9VwY2GEgs2gQMXrxxwwqQQscWAnAiWnmYLRr2vSF0P1o7/mDEAzdQ1U+9JxjAT9/ySwUdC8eEw5YoYpl17H/PjCZQ3YDgc1onUFgDFTKEECMy7hD4peEqZ8nqVGSDSzIxlKpXXIfIssihRbM/veJ5zkzLPsgP3uYTvf/3TIcS9c+9NS6Q3c8LaAu4nIgwYCVeWWoMZbqm9zydaoN9/SEK//5sbOH6DOP9RxJ11S/MGweZB8258ntvdjDHTr3jjfuL9PmB3yZsI7OsW0mDhBNVwCN8KpstWtg9a2c7p999M8MkBSIGuK7tEd4J8lgUWi1H0bLnECATLSwBJZEzoS4xBNORKysRetyo52NsLnoNfLXjwVM/BBrsSBgg7YVqTJUOnVSoJhUQqDAVdGVYAEczt7TlwDW5GuHABXatmi6A/cMJalNu4HYypRZhWIepOrUFKBfyvmz9HHtUIWRTG2ExxXlT2iygjueeZVc56MPy18W78KUvQt6uXmXVFsZeV2N8vK1Eu7bT6cWK2
XWEVdGZWqDyMHGn71XtVmTfNRy30dSMuZiuuj2HWqX+d/MVWL487dem1F7b5Zzn2rDD2kh0qozKnj/JmO1giQul46+bV3HYwSIpiYXSCZttfxzifc6I0DuHZRTk0y7xqLo8OSy7LpeWS6JWIW0ZREoVio3u8ai9OOQa5Q2VTQnbLUZpiiYSTG4K/gfElEbbPs0oROkqYiS89Ta4Z7UUIixuvbAZRpGnDevVnO6wB7NkA+FGwjsumHXlVeJwQ5kFoOza8x7qjUmGpYAzu/zy4AJa2dJGwle7mhU03YYZ4Gf77k62CMkrEadcnlcuIi0R684cjA7yddRtm04NcaoOTDefyLzvr5pU27Ma6NgccXedtjA2U3CPBSuGPEdbyP8bYLGm5CAAA"""
raw = gzip.decompress(base64.b64decode("".join(DIFF_B64.split())))
open("/tmp/crew-name.diff", "wb").write(raw)
subprocess.run(["git", "config", "user.email", "bot@radcat.pirates"], check=True)
subprocess.run(["git", "config", "user.name", "Radcat Bot"], check=True)
subprocess.run(["git", "apply", "/tmp/crew-name.diff"], check=True)
subprocess.run(["git", "add", "src/lib/dm-applications.js"], check=True)
subprocess.run(["git", "commit", "-m", "Show the KIZ server name on its crew application panel"], check=True)
subprocess.run(["git", "push", "origin", "HEAD:main"], check=True)
subprocess.run(["git", "rm", "-f", ".github/crew_patch.py", ".github/workflows/crew-patch.yml"], check=False)
subprocess.run(["git", "commit", "-m", "Remove temporary crew panel patch files"], check=False)
subprocess.run(["git", "push", "origin", "HEAD:main"], check=False)
print("done")
