import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { getVouchSettings, vouchColor, vouchStats, recentVouches, vouchLeaderboard, countVouches } from './vouches.js';

const PREFIX = 'vouchui';
const PAGE_SIZE = 5;
const TOP_PAGE_SIZE = 10;
const TTL_MS = 15 * 60 * 1000;

function id(parts) { return [PREFIX, ...parts].join(':'); }
function parse(customId) {
  const parts = String(customId || '').split(':');
  if (parts[0] !== PREFIX) return null;
  const userId = parts[2];
  const issuedAt = Number(parts[3]);
  if (!userId || !Number.isFinite(issuedAt)) return null;
  return { action: parts[1], userId, issuedAt, parts };
}
function expired(issuedAt, now = Date.now()) { return !Number.isFinite(issuedAt) || now - issuedAt > TTL_MS; }

function profileEmbed(guild, user, member, page) {
  const settings = getVouchSettings(guild.id);
  const color = vouchColor(settings.color);
  const stats = vouchStats(guild.id, user.id);
  const total = stats.received;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, pages - 1));
  const offset = safePage * PAGE_SIZE;
  const recent = recentVouches(guild.id, user.id, PAGE_SIZE + offset).slice(offset, offset + PAGE_SIZE);
  const displayName = member?.displayName || user.displayName || user.username;
  const description = recent.length
    ? recent.map((v) => `> ${v.reason}\n— <@${v.author_id}> · <t:${Math.floor(v.created_at / 1000)}:R>`).join('\n\n')
    : 'No vouches received yet.';
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: `${displayName}’s reputation`, iconURL: user.displayAvatarURL({ extension: 'png', size: 128 }) })
    .setTitle(`⭐ ${stats.received} ${stats.received === 1 ? 'vouch' : 'vouches'} received`)
    .setDescription(description.slice(0, 4096))
    .addFields(
      { name: 'Received', value: `**${stats.received}**`, inline: true },
      { name: 'Given', value: `**${stats.given}**`, inline: true },
      { name: 'First vouch', value: stats.firstAt ? `<t:${Math.floor(stats.firstAt / 1000)}:R>` : '—', inline: true },
    )
    .setFooter({ text: `${guild.name} · page ${safePage + 1}/${pages} · last ${recent.length} of ${stats.received}` })
    .setTimestamp();
  return { embed, safePage, pages };
}

function topEmbed(guild, page) {
  const settings = getVouchSettings(guild.id);
  const color = vouchColor(settings.color);
  const rows = vouchLeaderboard(guild.id, 50);
  const pages = Math.max(1, Math.ceil(rows.length / TOP_PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, pages - 1));
  const slice = rows.slice(safePage * TOP_PAGE_SIZE, (safePage + 1) * TOP_PAGE_SIZE);
  const MEDALS = ['🥇', '🥈', '🥉'];
  const description = slice.length
    ? slice.map((row, i) => {
        const idx = safePage * TOP_PAGE_SIZE + i;
        return `${MEDALS[idx] || `**${idx + 1}.**`} <@${row.target_id}> — **${row.total}** vouches`;
      }).join('\n')
    : 'No vouches recorded yet. Use `/vouch` to start building reputation.';
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle('🏆 Vouch Leaderboard')
    .setDescription(description)
    .setFooter({ text: `${guild.name} · page ${safePage + 1}/${pages} · top ${rows.length} by vouches received` })
    .setTimestamp();
  return { embed, safePage, pages, total: rows.length };
}

function profileComponents(userId, issuedAt, targetId, page, pages) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(id(['top', userId, issuedAt, '0'])).setLabel('🏆 Top leaderboard').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(id(['refresh', userId, issuedAt, 'profile', page, targetId])).setLabel('🔄 Refresh').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(id(['prev', userId, issuedAt, 'profile', page, targetId])).setLabel('◀ Prev').setStyle(ButtonStyle.Secondary).setDisabled(page <= 0),
      new ButtonBuilder().setCustomId(id(['next', userId, issuedAt, 'profile', page, targetId])).setLabel('Next ▶').setStyle(ButtonStyle.Secondary).setDisabled(page >= pages - 1),
    ),
  ];
}

function topComponents(userId, issuedAt, page, pages) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(id(['profile', userId, issuedAt, '0', 'self'])).setLabel('👤 My profile').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(id(['refresh', userId, issuedAt, 'top', page])).setLabel('🔄 Refresh').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(id(['prev', userId, issuedAt, 'top', page])).setLabel('◀ Prev').setStyle(ButtonStyle.Secondary).setDisabled(page <= 0),
      new ButtonBuilder().setCustomId(id(['next', userId, issuedAt, 'top', page])).setLabel('Next ▶').setStyle(ButtonStyle.Secondary).setDisabled(page >= pages - 1),
    ),
  ];
}

export function vouchProfilePayload(interaction, user, page = 0) {
  const guild = interaction.guild;
  const member = interaction.guild?.members?.cache?.get?.(user.id) || null;
  const { embed, safePage, pages } = profileEmbed(guild, user, member, page);
  const userId = interaction.user.id;
  const issuedAt = Date.now();
  return { embeds: [embed], components: profileComponents(userId, issuedAt, user.id, safePage, pages), allowedMentions: { parse: [] } };
}

export function vouchTopPayload(interaction, page = 0) {
  const guild = interaction.guild;
  const { embed, safePage, pages } = topEmbed(guild, page);
  const userId = interaction.user.id;
  const issuedAt = Date.now();
  return { embeds: [embed], components: topComponents(userId, issuedAt, safePage, pages), allowedMentions: { parse: [] } };
}

async function replyEphemeral(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) await interaction.followUp({ content, flags: 64 });
    else await interaction.reply({ content, flags: 64 });
  } catch { /* closed */ }
}
async function update(interaction, payload) {
  try {
    if (interaction.deferred && !interaction.replied) { await interaction.editReply(payload); return; }
    await interaction.update(payload);
  } catch (error) {
    if ([10062, 40060, 10008].includes(error?.code)) {
      await replyEphemeral(interaction, 'That menu expired. Run the command again.');
      return;
    }
    throw error;
  }
}

export async function handleVouchComponent(interaction) {
  if (!interaction?.isButton?.()) return false;
  const parsed = parse(interaction.customId);
  if (!parsed) return false;
  if (parsed.userId !== interaction.user?.id) {
    await replyEphemeral(interaction, `This menu belongs to <@${parsed.userId}>. Run the command yourself.`);
    return true;
  }
  if (expired(parsed.issuedAt)) {
    await replyEphemeral(interaction, 'This menu expired. Run the command again.');
    return true;
  }
  const { action, userId, issuedAt, parts } = parsed;
  const guild = interaction.guild;
  if (!guild) { await replyEphemeral(interaction, 'This only works in a server.'); return true; }

  if (action === 'top') {
    const { embed, safePage, pages } = topEmbed(guild, 0);
    await update(interaction, { embeds: [embed], components: topComponents(userId, issuedAt, safePage, pages), allowedMentions: { parse: [] } });
    return true;
  }
  if (action === 'profile') {
    const targetId = parts[5] === 'self' ? userId : parts[5];
    const target = await guild.members.fetch(targetId).catch(() => null);
    const user = target?.user || interaction.client.users.cache.get(targetId) || interaction.user;
    const page = Number(parts[4] || 0);
    const { embed, safePage, pages } = profileEmbed(guild, user, target, page);
    await update(interaction, { embeds: [embed], components: profileComponents(userId, issuedAt, user.id, safePage, pages), allowedMentions: { parse: [] } });
    return true;
  }
  if (action === 'refresh') {
    const view = parts[4];
    const page = Number(parts[5] || 0);
    if (view === 'top') {
      const { embed, safePage, pages } = topEmbed(guild, page);
      await update(interaction, { embeds: [embed], components: topComponents(userId, issuedAt, safePage, pages), allowedMentions: { parse: [] } });
      return true;
    }
    const targetId = parts[6] || userId;
    const target = await guild.members.fetch(targetId).catch(() => null);
    const user = target?.user || interaction.client.users.cache.get(targetId) || interaction.user;
    const { embed, safePage, pages } = profileEmbed(guild, user, target, page);
    await update(interaction, { embeds: [embed], components: profileComponents(userId, issuedAt, user.id, safePage, pages), allowedMentions: { parse: [] } });
    return true;
  }
  if (action === 'prev' || action === 'next') {
    const view = parts[4];
    const page = Number(parts[5] || 0);
    const delta = action === 'prev' ? -1 : 1;
    if (view === 'top') {
      const { embed, safePage, pages } = topEmbed(guild, page + delta);
      await update(interaction, { embeds: [embed], components: topComponents(userId, issuedAt, safePage, pages), allowedMentions: { parse: [] } });
      return true;
    }
    const targetId = parts[6] || userId;
    const target = await guild.members.fetch(targetId).catch(() => null);
    const user = target?.user || interaction.client.users.cache.get(targetId) || interaction.user;
    const { embed, safePage, pages } = profileEmbed(guild, user, target, page + delta);
    await update(interaction, { embeds: [embed], components: profileComponents(userId, issuedAt, user.id, safePage, pages), allowedMentions: { parse: [] } });
    return true;
  }
  await replyEphemeral(interaction, 'That control is not valid here.');
  return true;
}
