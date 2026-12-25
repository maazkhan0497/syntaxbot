#!/usr/bin/env python3
"""One-time patch: add /purge and fold randominterval into /autogen."""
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


PURGE_JS = r'''/**
 * /purge — instantly delete messages in this channel.
 *
 * `/purge` deletes the last 100 messages. Give `amount` for another count
 * (1–1000). Turn on `all` to delete every message in the channel.
 * Discord allows bulk delete for messages newer than 14 days; older messages
 * are deleted one by one. Needs Manage Messages.
 */
import { PermissionsBitField } from 'discord.js';
import { slash, respondError, safeExecute } from './util.js';

const FLAGS = PermissionsBitField.Flags;
const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;
const DEFAULT_AMOUNT = 100;
const MAX_AMOUNT = 1000;

export const data = slash('purge', 'Instantly delete messages in this channel')
  .addIntegerOption((option) => option
    .setName('amount')
    .setDescription('How many recent messages to delete (default 100)')
    .setMinValue(1)
    .setMaxValue(MAX_AMOUNT))
  .addBooleanOption((option) => option
    .setName('all')
    .setDescription('Delete every message in this channel'));

async function deleteOne(message) {
  try {
    await message.delete();
    return true;
  } catch {
    return false;
  }
}

async function purge(channel, { amount, all, onProgress }) {
  let deleted = 0;
  let remaining = all ? Infinity : amount;
  while (remaining > 0) {
    const limit = Math.min(100, remaining === Infinity ? 100 : remaining);
    const fetched = await channel.messages.fetch({ limit }).catch(() => null);
    const batch = fetched ? [...fetched.values()] : [];
    if (!batch.length) break;

    const cutoff = Date.now() - TWO_WEEKS_MS;
    const recent = batch.filter((message) => message.createdTimestamp > cutoff);
    const old = batch.filter((message) => message.createdTimestamp <= cutoff);
    let batchDeleted = 0;

    // Discord bulk delete takes 2 to 100 recent messages at once.
    if (recent.length >= 2 && typeof channel.bulkDelete === 'function') {
      try {
        const removed = await channel.bulkDelete(recent.map((message) => message.id), true);
        batchDeleted += removed?.size ?? recent.length;
      } catch {
        for (const message of recent) {
          if (await deleteOne(message)) batchDeleted += 1;
        }
      }
    } else {
      for (const message of recent) {
        if (await deleteOne(message)) batchDeleted += 1;
      }
    }
    for (const message of old) {
      if (await deleteOne(message)) batchDeleted += 1;
    }

    deleted += batchDeleted;
    if (!all) remaining -= batch.length;
    if (onProgress) onProgress(deleted);
    // Stop when a batch is not fully removed, so `all` cannot loop forever.
    if (batchDeleted === 0) break;
    if (all && batchDeleted < batch.length) break;
  }
  return deleted;
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.guildId) {
      await respondError(interaction, 'Purge only works inside a server.');
      return;
    }
    const channel = interaction.channel;
    if (!channel?.isTextBased?.() || !channel.messages) {
      await respondError(interaction, 'I can only delete messages in text channels.');
      return;
    }
    if (!interaction.memberPermissions?.has(FLAGS.ManageMessages)) {
      await respondError(interaction, 'You need **Manage Messages** to delete messages.');
      return;
    }
    const me = interaction.guild?.members?.me;
    const botPerms = interaction.appPermissions
      || (me && channel.permissionsFor?.(me))
      || me?.permissions;
    if (!botPerms?.has?.(FLAGS.ManageMessages) || !botPerms?.has?.(FLAGS.ReadMessageHistory)) {
      await respondError(interaction, 'I need **Manage Messages** and **Read Message History** to delete messages.');
      return;
    }

    const all = interaction.options.getBoolean('all') === true;
    const amount = Math.min(Math.max(interaction.options.getInteger('amount') || DEFAULT_AMOUNT, 1), MAX_AMOUNT);

    await interaction.deferReply({ ephemeral: true }).catch(() => {});

    let lastEdit = 0;
    const onProgress = (count) => {
      if (Date.now() - lastEdit < 3000) return;
      lastEdit = Date.now();
      interaction.editReply({ content: `Deleting messages… **${count}** deleted so far.` }).catch(() => {});
    };

    const deleted = await purge(channel, { amount, all, onProgress });
    await interaction.editReply({
      content: deleted
        ? `Deleted **${deleted}** message${deleted === 1 ? '' : 's'} in <#${channel.id}>.`
        : 'No messages to delete.',
    }).catch(() => {});
  });
}
'''

if not os.path.exists(path('src/commands/index.js')):
    print('not in the repo root')
    sys.exit(1)

write('src/commands/purge.js', PURGE_JS)
print('created src/commands/purge.js')

replace_once(
    'src/commands/index.js',
    "  // Folded into /balance view as assets, earning and cooldowns.\n  'assets.js', 'earning.js', 'cd.js',\n]);",
    "  // Folded into /balance view as assets, earning and cooldowns.\n  'assets.js', 'earning.js', 'cd.js',\n  // Folded into /autogen as the randominterval subcommand so /purge fits the\n  // global command list at 100.\n  'randominterval.js',\n]);",
)

replace_once(
    'src/commands/autogen.js',
    "import { config } from '../lib/config.js';",
    "import { config } from '../lib/config.js';\nimport { execute as randomInterval } from './randominterval.js';",
)

replace_once(
    'src/commands/autogen.js',
    "export const data = slash('autogen', 'Set up automatic message generation')\n  .addSubcommand(enable)\n  .addSubcommand(disable)\n  .addSubcommand(types)\n  .addSubcommand(test)\n  .addSubcommand(new SlashCommandSubcommandBuilder().setName('status').setDescription('Show current automatic generation settings'));",
    "const randominterval = new SlashCommandSubcommandBuilder()\n  .setName('randominterval')\n  .setDescription('Randomize the time between automatic posts')\n  .addBooleanOption((option) => option.setName('enabled').setDescription('Turn randomized intervals on or off').setRequired(true))\n  .addChannelOption((option) =>\n    option\n      .setName('channel')\n      .setDescription('Apply to this channel only')\n      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),\n  );\n\nexport const data = slash('autogen', 'Set up automatic message generation')\n  .addSubcommand(enable)\n  .addSubcommand(disable)\n  .addSubcommand(types)\n  .addSubcommand(test)\n  .addSubcommand(randominterval)\n  .addSubcommand(new SlashCommandSubcommandBuilder().setName('status').setDescription('Show current automatic generation settings'));",
)

replace_once(
    'src/commands/autogen.js',
    "      const sub = interaction.options.getSubcommand();\n      const premium = isPremiumGuild(interaction.guildId);",
    "      const sub = interaction.options.getSubcommand();\n      if (sub === 'randominterval') {\n        await randomInterval(interaction);\n        return;\n      }\n      const premium = isPremiumGuild(interaction.guildId);",
)

replace_once(
    'src/lib/simple-mode.js',
    "  // Moderation\n  'ban', 'kick', 'warn', 'timeout',",
    "  // Moderation\n  'ban', 'kick', 'warn', 'timeout', 'purge',",
)

replace_once(
    'src/lib/help-menu.js',
    "      ['autogen', 'set up automatic message generation'],\n      ['randominterval', 'randomise that timer'],",
    "      ['autogen', 'set up automatic message generation, including a random timer'],",
)

replace_once(
    'src/lib/help-menu.js',
    "      ['snipe', 'recently deleted messages in this channel'],\n      ['jail', 'jail a member or give their roles back'],",
    "      ['purge', 'delete recent messages, or every message in this channel'],\n      ['snipe', 'recently deleted messages in this channel'],\n      ['jail', 'jail a member or give their roles back'],",
)

replace_once(
    'scripts/smoke-test.js',
    "'autogen', 'randominterval', 'event'",
    "'autogen', 'purge', 'event'",
)

# Remove the temporary workflow and this script in the same commit.
for temp in ('.github/workflows/apply-purge.yml', '.github/purge-patch.py'):
    if os.path.exists(path(temp)):
        os.remove(path(temp))
        print(f'removed {temp}')

print('purge patch applied')
