#!/usr/bin/env python3
"""One-time patch: bot-commands reply and Rank level-up channel."""
import os
import sys

ROOT = os.getcwd()


def path(*parts):
    return os.path.join(ROOT, *parts)


def read(rel):
    with open(path(rel), encoding='utf-8') as f:
        return f.read()


def write(rel, text):
    os.makedirs(os.path.dirname(path(rel)), exist_ok=True)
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
    'src/lib/command-channel.js',
    "import { isBotOwner } from './owners.js';\nimport { canonicalCommandName } from './command-names.js';\n\n/** Commands that every member may use in any channel. */\nconst ANY_CHANNEL_COMMANDS = new Set(['help', 'serverinfo']);\n\nfunction isAnyChannelCommand(name) {\n  return ANY_CHANNEL_COMMANDS.has(canonicalCommandName(String(name || '').trim().toLowerCase()));\n}\n\nfunction normalizedName(name) {",
    "import { isBotOwner } from './owners.js';\n\nfunction normalizedName(name) {",
)

replace_once(
    'src/lib/command-channel.js',
    "/** Why this command should be rejected, or null when it may run here. */\nexport function commandChannelIssue(guild, member, channelId, commandName = null) {\n  if (!guild) return null;\n  if (commandName && isAnyChannelCommand(commandName)) return null;\n  if (isStaffMember(guild, member)) return null;\n\n  const channel = findBotCommandsChannel(guild);\n  if (!channel) {\n    return 'Commands for members without a staff role are limited to the bot-commands channel, but I could not find one. Ask staff to create #bot-commands.';\n  }\n  if (String(channelId) === String(channel.id)) return null;\n  return `Commands for members without a staff role only work in ${channel}. Staff can use commands anywhere.`;\n}",
    "/** Why this command should be rejected, or null when it may run here. */\nexport function commandChannelIssue(guild, member, channelId) {\n  if (!guild) return null;\n  if (isStaffMember(guild, member)) return null;\n\n  const channel = findBotCommandsChannel(guild);\n  if (!channel) {\n    return 'Commands for members without a staff role are limited to the bot-commands channel, but I could not find one. Ask staff to create #bot-commands.';\n  }\n  if (String(channelId) === String(channel.id)) return null;\n  // Just the channel mention: it shows the member where to use commands.\n  return `<#${channel.id}>`;\n}",
)

replace_once(
    'src/index.js',
    "import { awardMessageXP } from './lib/xp.js';",
    "import { awardMessageXP, updateXPSettings } from './lib/xp.js';",
)

replace_once(
    'src/index.js',
    "    // One-time approval + full command registration for The Radcat Pirates.",
    "    // One-time level-up channel for The Radcat Pirates: post level-ups in Rank.\n    try {\n      const rankSeedKey = 'level_channel_seed:1543588285841022976';\n      if (getMeta(rankSeedKey) !== '1') {\n        const rankGuildId = '1543588285841022976';\n        const rankGuild = ready.guilds.cache.get(rankGuildId)\n          || await ready.guilds.fetch(rankGuildId).catch(() => null);\n        const rankChannel = rankGuild\n          ? await rankGuild.channels.fetch('1586042547443073095').catch(() => null)\n          : null;\n        if (rankChannel?.isTextBased?.()) {\n          updateXPSettings(rankGuildId, { level_channel_id: rankChannel.id });\n          setMeta(rankSeedKey, '1');\n          log.info(`level-up messages in ${rankGuild.name} now go to #${rankChannel.name} (${rankChannel.id})`);\n        }\n      }\n    } catch (error) {\n      log.warn(`level channel seed failed: ${error?.message || error}`);\n    }\n\n    // One-time approval + full command registration for The Radcat Pirates.",
)

# Remove the temporary workflow and this script in the same commit.
for temp in ('.github/workflows/apply-rank.yml', '.github/rank-patch.py'):
    if os.path.exists(path(temp)):
        os.remove(path(temp))
        print(f'removed {temp}')

print('rank patch applied')
