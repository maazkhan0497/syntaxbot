import base64, gzip, subprocess

# Fix the import name for the DM application DM handler.
diff = gzip.decompress(base64.b64decode(
    "H4sIAAAAAAACA7VUX2/aMBB/z6e4SZNKRZzAmv5R97C2IO1lSNPoB6hJLsGbY0e2U0CU714nmDa4ZG/lgcR3vz93ZzsZy3MgpGAGaKxVGjOR4Tr6q2FxtAza"
    "FxgleH0zvoyiizG9uqAZjEejqyQJCCEePxgOh77G3R2QmyS8hmH7b5esrKQysAVtqDLzdIlZzfHwVLCDXMkSzqKYs0VcsGekK7oh2gG0VT37HrzLLKnIOD6y"
    "9B+a31Qgn6HWtMDwY2YiLUmgMJ6JaSGkajCn5ed11aw9aRd9kz22fMR1kyptKISUS+3ip2IhFJbQvj5sJlbFVhKCkXW6PABULe5rI1vSwWiG5QLVL6TP6LWk"
    "96WRfWs9Q7uvKs5SapgUXmedTN/Q6DvEyRNPflr2GxzlOgNEoWvVtW83TnveWUk+2g/7u5uWn2/vD/dPVThTt+GeiKoKUu4BRMnaoDqt407DFDUr/Cke5fo2"
    "Kt2DSNaieqp94HL93zuysIDuDWkudvLtsrnZ+4cNUL0RKeS1SJu5QEmZGJzDNoDmx3IYfHENR0XNePaWAohjmM6ACr1CpSGXCswSYW5onofw030DYMIpK6EZ"
    "5UThCo724KBk1MbKErcCy7Pfuf7zOHAVndvzc4pz6hB1OI6xAwtJlzBApaTq9AXAZRGtqBKDp065TbOtPhMF5JRxzG7h67Zl/4icPLy8QBvZPXWcglcfXmG2"
    "vwUAAA=="
))
open('/tmp/round7.diff', 'wb').write(diff)
subprocess.run(['git', 'apply', '/tmp/round7.diff'], check=True)

subprocess.run(['git', 'config', 'user.name', 'github-actions[bot]'], check=True)
subprocess.run(['git', 'config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'], check=True)
subprocess.run(['git', 'add', 'src/index.js'], check=True)
subprocess.run(['git', 'commit', '-m', 'Fix the DM application DM handler import name'], check=True)
subprocess.run(['git', 'rm', '-q', '.github/round7-patch.py', '.github/workflows/apply-round7.yml'], check=True)
subprocess.run(['git', 'commit', '-m', 'Remove temporary round 7 patch files'], check=True)
subprocess.run(['git', 'push', 'origin', 'HEAD:main'], check=True)
