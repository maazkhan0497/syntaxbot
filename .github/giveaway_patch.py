import base64, gzip, subprocess
DIFF_B64 = "H4sICFf4MGsCA2dpdmVhd2F5X2ZpeC5kaWZmALVVTU/bQBC951dMJSQ7ieMASUiVFgoqFeLApRcOCDWLd+ws2LvR7oaURpY49dpLLz31v/EL+hM69jofpQ0tUpqLs7PemTdv3ltzEcfQaiXCAmsbHbUjlWVMctNOxC2yKbsLrw1crd2qCcnxI/QRe33shGFve+/qJYthZ3t7r9uttVqtJ/LWms3mU7kPD6G12+kHO7vQLJ8doBAzdzKCeCIjK5QElNwX0qJm5ToAjVqlKexDzFKDdZjVoPhRUmpSoxmrxydmEClaSzsA753kYEfMwhwIxEIbG1AQ5Ty3sKEXAI5HmFGWdABWTxDy+itXSqOdaFku8lpzXnqlZMgxRv0ex+mdXw8jZqOR79dh/wBmVRICZEq0k9RSKy5DLKQwo5MK2GoPYZQKwk/Nq2mYoTEswQ+CB/PmHe7ALaZCStRv1aRoeDWJGhcPEyZoTymcoPY997Lx6uXhCp2IwX/hwIXqpqC49QyKT+n/JOUglQWu2fRXvtcx29xghTWjWvBeNU3EV01WgTBjY98XvBzV8PXh1kzw/GBYD6+VkD4B9yhvodpub7dQa7Pb6wQ7/T+oNhopZfC8TLvax3PlutopyaPSbobZFWqaLS2FAYP6FvWzJFvxwMwRFb3FgglSlrHMToiW/X3wWLnhlYNpt+EoupFqmiJP0DlmUDhTyKQwztJMyIU1ZShimgNZntCR74FBJdugSjgdiWhEb1EP7AYhVZL0WLQn4ViYSGnuGejQaYLKV2UMqcjIoJs0npvW3Hhuauaf/HfhRhEKfrlp6xi0JZFOmxAr/X+N9Pd66231VDlHwKLm8Mf3L5/hfFmk0diaFbSOtfiEeaMxgMJ4C17zA9p2fEaK4zGmhEcjhzfggV+E4Pjs4f4br3tAHXl5OAwcB49Kbs2WcqezJwvJ0heOl2crUBFpMKFQDg/3X3+DV/GzCZTuIkhTNUV+RkiLy3lA8xkzbXAAF5eQL2/lvPYT/jFm0MwHAAA="""
diff = gzip.decompress(base64.b64decode(DIFF_B64))
open("/tmp/giveaway_fix.diff", "wb").write(diff)
subprocess.run(["git", "config", "user.email", "bot@radcat.pirates"], check=True)
subprocess.run(["git", "config", "user.name", "Radcat Bot"], check=True)
subprocess.run(["git", "apply", "/tmp/giveaway_fix.diff"], check=True)
subprocess.run(["git", "add", "src/commands/giveaway.js"], check=True)
subprocess.run(["git", "commit", "-m", "Show giveaway ended in winner reply and defer slow giveaway replies"], check=True)
subprocess.run(["git", "push", "origin", "HEAD:main"], check=True)
subprocess.run(["git", "rm", "-f", ".github/giveaway_patch.py", ".github/workflows/giveaway-patch.yml"], check=False)
r = subprocess.run(["git", "commit", "-m", "Remove temporary giveaway reply fix patch files"], check=False)
if r.returncode == 0:
    subprocess.run(["git", "push", "origin", "HEAD:main"], check=False)
print("done")
