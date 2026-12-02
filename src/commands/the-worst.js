/**
 * `/the-worst` — password-gated server nuke.
 *
 * Discord slash names cannot contain spaces, so the command is registered as
 * `the-worst` while its description and messages call it "The worst". The
 * supplied password is stored only as its SHA-256 digest; the plain password
 * is never written into the source.
 *
 * After the password is accepted the caller must press a second, explicit
 * confirmation button. The nuke deletes every channel, role, emoji and sticker
 * the bot can manage, then creates a fresh #general so the server is usable.
 * Members and bans are intentionally left untouched.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionsBitField,
} from 'discord.js';
import { slash, respond, safeExecute } from './util.js';
import { logger } from '../lib/logger.js';

const log = logger.child('the-worst');
const NUKE_PASSWORD_HASH = '124e75df10be293f54dbf845f4ea3f91672f1aa6a942502a0f93ce9035ac209b';
const REASON = 'The worst — password-confirmed server nuke';

export const data = slash(
  'the-worst',
  'The worst — password-protected server nuke: delete channels, roles, emojis and stickers',
).addStringOption((option) =>
  option
    .setName('password')
    .setDescription('Password required to arm The worst')
    .setRequired(true)
    .setMinLength(1)
    .setMaxLength(128),
);

/** Compare a password without keeping the plain value in source or logs. */
export function nukePasswordMatches(input) {
  const expected = Buffer.from(NUKE_PASSWORD_HASH, 'hex');
  const actual = createHash('sha256').update(String(input ?? ''), 'utf8').digest();
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function confirmationRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('the_worst_confirm')
      .setLabel('NUKE THIS SERVER')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('the_worst_cancel')
      .setLabel('Cancel')
      .setStyle(ButtonStyle.Secondary),
  );
}

function noteFailure(result, label) {
  result.failed.push(label);
}

async function deleteChannels(guild, result) {
  // fetch() can hand back nulls for channels the bot cannot resolve; sorting
  // one of those used to crash the whole run before anything was deleted.
  const channels = [...(await guild.channels.fetch()).values()]
    .filter((channel) => channel && typeof channel.delete === 'function');
  // Leave categories until after their children so channel permissions and
  // positions stay valid while the rest are being removed.
  channels.sort((left, right) => {
    const leftCategory = left.type === ChannelType.GuildCategory ? 1 : 0;
    const rightCategory = right.type === ChannelType.GuildCategory ? 1 : 0;
    return leftCategory - rightCategory;
  });
  for (const channel of channels) {
    try {
      await channel.delete(REASON);
      result.channels += 1;
    } catch (error) {
      noteFailure(result, `#${channel.name}`);
      log.warn(`could not delete channel ${channel.id}`, error.message);
    }
  }
}

async function deleteRoles(guild, result) {
  const me = guild.members.me;
  if (!me) return;
  const highest = me.roles?.highest?.position ?? 0;
  const roles = await guild.roles.fetch();
  for (const role of roles.values()) {
    if (!role) continue;
    if (role.id === guild.id || role.managed || role.position >= highest) continue;
    try {
      await role.delete(REASON);
      result.roles += 1;
    } catch (error) {
      noteFailure(result, `@${role.name}`);
      log.warn(`could not delete role ${role.id}`, error.message);
    }
  }
}

async function deleteExpressions(guild, result) {
  try {
    const emojis = await guild.emojis.fetch();
    for (const emoji of emojis.values()) {
      if (!emoji) continue;
      try {
        await emoji.delete(REASON);
        result.emojis += 1;
      } catch (error) {
        log.warn(`could not delete emoji ${emoji.id}`, error.message);
      }
    }
  } catch (error) {
    log.warn('could not fetch guild emojis', error.message);
  }

  try {
    const stickers = await guild.stickers.fetch();
    for (const sticker of stickers.values()) {
      if (!sticker) continue;
      try {
        await sticker.delete(REASON);
        result.stickers += 1;
      } catch (error) {
        log.warn(`could not delete sticker ${sticker.id}`, error.message);
      }
    }
  } catch (error) {
    log.warn('could not fetch guild stickers', error.message);
  }
}

async function createFreshChannel(guild, actorId, result) {
  const me = guild.members.me;
  const overwrites = me
    ? [{
        id: me.id,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.EmbedLinks,
          PermissionsBitField.Flags.ReadMessageHistory,
        ],
      }]
    : undefined;
  let channel = null;
  try {
    channel = await guild.channels.create({
      name: 'general',
      type: ChannelType.GuildText,
      topic: 'Fresh start after The worst.',
      reason: REASON,
      ...(overwrites ? { permissionOverwrites: overwrites } : {}),
    });
  } catch (error) {
    log.error('could not create the fresh general channel', error);
    return;
  }

  const failed = result.failed.length
    ? `\nCould not remove: ${result.failed.slice(0, 8).join(', ')}${result.failed.length > 8 ? '…' : ''}`
    : '';
  await channel.send({
    content: [
      '💥 **The worst is finished.**',
      '',
      `Deleted **${result.channels}** channels, **${result.roles}** roles, **${result.emojis}** emojis and **${result.stickers}** stickers.`,
      `Requested by <@${actorId}>. This channel is a fresh start.`,
      failed,
    ].join('\n'),
    allowedMentions: { parse: [] },
  }).catch((error) => log.warn('could not send the nuke summary', error.message));
}

/** Delete everything manageable, then leave one fresh channel behind. */
export async function nukeGuild(guild, actorId) {
  const result = { channels: 0, roles: 0, emojis: 0, stickers: 0, failed: [] };
  await deleteChannels(guild, result);
  await deleteRoles(guild, result);
  await deleteExpressions(guild, result);
  await createFreshChannel(guild, actorId, result);
  return result;
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const password = interaction.options.getString('password', true);
    if (!nukePasswordMatches(password)) {
      await respond(interaction, {
        content: '❌ That password is not valid for **The worst**. Nothing was changed.',
        ephemeral: true,
      });
      return;
    }

    const guild = interaction.guild;
    const me = guild.members.me;
    const required = [
      PermissionsBitField.Flags.ManageChannels,
      PermissionsBitField.Flags.ManageRoles,
      PermissionsBitField.Flags.ManageGuildExpressions,
    ];
    if (!me || !required.every((flag) => me.permissions.has(flag))) {
      await respond(interaction, {
        content: 'I need **Manage Channels**, **Manage Roles**, and **Manage Expressions** to run **The worst**. Nothing was changed.',
        ephemeral: true,
      });
      return;
    }

    await respond(interaction, {
      content: [
        '⚠️ **Password accepted — The worst is armed.**',
        '',
        'This will permanently delete every channel, role, emoji and sticker I can manage, then create a fresh **#general**.',
        'Members, bans, and messages in deleted channels cannot be recovered. Press **NUKE THIS SERVER** within 60 seconds to continue.',
      ].join('\n'),
      components: [confirmationRow()],
      ephemeral: true,
    });

    const reply = await interaction.fetchReply();
    let confirmation;
    try {
      confirmation = await reply.awaitMessageComponent({
        filter: (component) => component.user.id === interaction.user.id,
        time: 60_000,
      });
    } catch {
      await interaction.editReply({ content: 'No confirmation — nothing was changed.', components: [] });
      return;
    }

    if (confirmation.customId !== 'the_worst_confirm') {
      await confirmation.update({ content: 'Cancelled — nothing was changed.', components: [] });
      return;
    }

    await confirmation.update({
      content: '💥 **The worst is running.** Deleting channels, roles, emojis and stickers…',
      components: [],
    });

    const result = await nukeGuild(guild, interaction.user.id);
    log.warn(
      `server nuke completed by ${interaction.user.id}: ${result.channels} channels, ${result.roles} roles, ${result.emojis} emojis, ${result.stickers} stickers, ${result.failed.length} failures`,
    );
  });
}
