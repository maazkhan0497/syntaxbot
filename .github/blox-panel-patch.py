#!/usr/bin/env python3
"""One-time patch: wire the Blox Fruits welcome panel button handler into the bot."""
import os
import sys

ROOT = os.getcwd()


def path(*parts):
    return os.path.join(ROOT, *parts)


def read(rel):
    with open(path(rel), encoding='utf-8') as f:
        return f.read()


def write(rel, text):
    with open(path(rel), 'w', encoding='utf-8') as f:
        f.write(text)


def replace_once(rel, old, new):
    text = read(rel)
    count = text.count(old)
    if count != 1:
        print(f'{rel}: expected 1 match, got {count}')
        sys.exit(1)
    write(rel, text.replace(old, new, 1))
    print(f'patched {rel}')


if not os.path.exists(path('src/index.js')):
    print('not in the repo root')
    sys.exit(1)

replace_once(
    'src/index.js',
    "import { handleChannelDesignMessage, handleChannelDesignComponent } from './lib/channel-designs.js';\n",
    "import { handleChannelDesignMessage, handleChannelDesignComponent } from './lib/channel-designs.js';\nimport { handleBloxPanelComponent } from './lib/blox-panel.js';\n",
)

replace_once(
    'src/index.js',
    "    if (await handleHelpComponent(interaction)) return;\n    if ((interaction.isStringSelectMenu() || interaction.isButton()) && (await handleAotrComponent(interaction))) return;",
    "    if (await handleHelpComponent(interaction)) return;\n    if (await handleBloxPanelComponent(interaction)) return;\n    if ((interaction.isStringSelectMenu() || interaction.isButton()) && (await handleAotrComponent(interaction))) return;",
)

# Remove the temporary workflow and this script in the same commit.
for temp in ('.github/workflows/apply-blox-panel.yml', '.github/blox-panel-patch.py'):
    if os.path.exists(path(temp)):
        os.remove(path(temp))
        print(f'removed {temp}')

print('blox panel patch applied')
