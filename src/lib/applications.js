import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} from 'discord.js';
import { config } from './config.js';
import { getDb } from './db.js';
import { logger } from './logger.js';
import { PermissionFlagsBits } from 'discord.js';

const log = logger.child('applications');
const PREFIX = 'apply';
const BUTTON_APPLY = `${PREFIX}:apply`;
const BUTTON_ACCEPT = `${PREFIX}:accept`;
const BUTTON_DECLINE = `${PREFIX}:decline`;
const MODAL_APPLY = `${PREFIX}:modal`;
const EPH = MessageFlags.Ephemeral;

function ensureTable() {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      applicant_id TEXT NOT NULL,
      answers TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewer_id TEXT,
      reviewed_at INTEGER,
      channel_id TEXT,
      message_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_applications_guild_status ON applications (guild_id, status);
  `);
}

function canManage(member) {
  if (!member) return false;
  const perms = member.permissions;
  if (!perms?.has) return false;
  return Boolean(
    perms.has(PermissionFlagsBits.Administrator) ||
    perms.has(PermissionFlagsBits.ManageGuild),
  );
}

function normalize(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function reviewRoles(guild) {
  const wanted = [
    'owner', 'community manager', 'commander',
    '☠・𝖔𝖜𝖓𝖊𝖗', '⛩️・𝖈𝖔𝖒𝖒𝖚𝖓𝖎𝖙𝖞 𝖒𝖆𝖓𝖆𝖌𝖊𝖗', 'commander',
  ];
  return [...guild.roles.cache.values()].filter((role) => {
    const name = String(role.name || '').toLowerCase();
    return wanted.some((word) => name.includes(String(word).toLowerCase()));
  });
}

function canReview(guild, member) {
  if (!guild || !member) return false;
  if (canManage(member)) return true;
  const ids = new Set(reviewRoles(guild).map((role) => role.id));
  return [...(member.roles?.cache?.values() || [])].some((role) => ids.has(role.id));
}

function modal() {
  const input = (cid, label, placeholder, required = true) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(cid)
        .setLabel(label)
        .setPlaceholder(placeholder)
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(required)
        .setMaxLength(1000),
    );
  return new ModalBuilder()
    .setCustomId(MODAL_APPLY)
    .setTitle('Moderation application')
    .addComponents(
      input('q1', 'Why do you want to be a moderator?', 'Tell us your motivation', true),
      input('q2', 'What moderation experience do you have?', 'Servers, roles, situations', true),
      input('q3', 'How would you handle a rule-breaking member?', 'Step by step', true),
      input('q4', 'Availability / timezone', 'When can you be active?', true),
      input('q5', 'Anything else we should know?', 'Optional', false),
    );
}

export function applicationPanelPayload() {
  const embed = new EmbedBuilder()
    .setColor(config.colors.brand)
    .setDescription(
      '## 📝 Moderation Applications\n' +
      'Want to join the moderation team? Click **Apply** to submit your application.',
    )
    .setFooter({ text: 'Applications are reviewed by the moderation team' });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(BUTTON_APPLY).setLabel('Apply').setEmoji('📝').setStyle(ButtonStyle.Success),
  );
  return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

export async function handleApplicationMessage(message) {
  if (!message.guild || message.author.bot) return false;
  const trimmed = message.content.trim();
  if (!/^(apply|application|applypanel)(?:\s|$)/i.test(trimmed)) return false;

  // Only managers post the panel, so it stays a staff tool.
  if (!canManage(message.member)) return false;

  await message.reply(applicationPanelPayload()).catch((error) => {
    log.warn(`could not post application panel: ${error.message}`);
  });
  return true;
}

function reviewEmbed(application, applicant, status, reviewer = null) {
  const answers = (() => {
    try { return JSON.parse(application.answers || '[]'); } catch { return []; }
  })();
  const questions = [
    'Why do you want to be a moderator?',
    'What moderation experience do you have?',
    'How would you handle a rule-breaking member?',
    'Availability / timezone',
    'Anything else we should know?',
  ];
  const embed = new EmbedBuilder()
    .setColor(status === 'accepted' ? config.colors.success : status === 'declined' ? config.colors.danger : config.colors.brand)
    .setDescription(`## 📝 Application #${application.id}\nApplicant: ${applicant}\nStatus: **${status}**${reviewer ? `\nReviewed by: ${reviewer}` : ''}`)
    .setTimestamp(application.created_at ? application.created_at * 1000 : Date.now());
  for (let i = 0; i < questions.length; i += 1) {
    const value = String(answers[i] || '—').slice(0, 1024);
    embed.addFields({ name: questions[i], value: value || '—', inline: false });
  }
  return embed;
}

export async function handleApplicationComponent(interaction) {
  if (!interaction.isButton() && !interaction.isModalSubmit()) return false;
  const id = interaction.customId;
  if (!id.startsWith(PREFIX + ':')) return false;

  const guild = interaction.guild;
  if (!guild) return false;
  ensureTable();

  try {
    if (interaction.isButton() && id === BUTTON_APPLY) {
      await interaction.showModal(modal());
      return true;
    }

    if (interaction.isModalSubmit() && id === MODAL_APPLY) {
      await interaction.deferReply({ ephemeral: true }).catch(() => {});
      const applicant = interaction.user;
      const answers = ['q1', 'q2', 'q3', 'q4', 'q5'].map((key) => {
        try { return interaction.fields.getTextInputValue(key); } catch { return ''; }
      });
      const now = Math.floor(Date.now() / 1000);
      const insert = getDb().prepare(
        'INSERT INTO applications (guild_id, applicant_id, answers, status, created_at) VALUES (?,?,?,?,?)',
      ).run(guild.id, applicant.id, JSON.stringify(answers), 'pending', now);
      const applicationId = insert.lastInsertRowid;

      const roles = reviewRoles(guild);
      const roleMentions = roles.map((role) => `<@&${role.id}>`).join(' ');
      const channel = interaction.channel;
      const embed = reviewEmbed(
        { id: applicationId, answers: JSON.stringify(answers), created_at: now, status: 'pending' },
        `${applicant}`,
        'pending',
      );
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${BUTTON_ACCEPT}:${applicationId}`).setLabel('Accept').setEmoji('✅').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`${BUTTON_DECLINE}:${applicationId}`).setLabel('Decline').setEmoji('❌').setStyle(ButtonStyle.Danger),
      );
      const sent = await channel.send({
        content: roleMentions || undefined,
        embeds: [embed],
        components: [row],
        allowedMentions: { roles: roles.map((role) => role.id), parse: [] },
      }).catch((error) => {
        log.warn(`could not post application review: ${error.message}`);
        return null;
      });

      if (sent) {
        getDb().prepare('UPDATE applications SET channel_id=?, message_id=? WHERE id=?')
          .run(channel.id, sent.id, applicationId);
      }

      await interaction.editReply({ content: 'Your application has been submitted for review.' }).catch(() => {});
      return true;
    }

    if (interaction.isButton() && (id.startsWith(`${BUTTON_ACCEPT}:`) || id.startsWith(`${BUTTON_DECLINE}:`))) {
      const applicationId = Number(id.split(':')[2]);
      if (!Number.isFinite(applicationId)) return false;

      if (!canReview(guild, interaction.member)) {
        await interaction.reply({ content: 'Only the review team can decide applications.', ephemeral: true }).catch(() => {});
        return true;
      }

      const accepted = id.startsWith(`${BUTTON_ACCEPT}:`);
      const status = accepted ? 'accepted' : 'declined';
      const now = Math.floor(Date.now() / 1000);
      const application = getDb().prepare('SELECT * FROM applications WHERE id=? AND guild_id=?').get(applicationId, guild.id);
      if (!application) {
        await interaction.reply({ content: 'That application no longer exists.', ephemeral: true }).catch(() => {});
        return true;
      }
      if (application.status !== 'pending') {
        await interaction.reply({ content: `This application is already ${application.status}.`, ephemeral: true }).catch(() => {});
        return true;
      }

      getDb().prepare('UPDATE applications SET status=?, reviewer_id=?, reviewed_at=? WHERE id=?')
        .run(status, interaction.user.id, now, applicationId);

      const applicant = await guild.members.fetch(application.applicant_id).catch(() => null);
      const applicantText = applicant ? `${applicant}` : `<@${application.applicant_id}>`;
      const updated = getDb().prepare('SELECT * FROM applications WHERE id=?').get(applicationId);
      const embed = reviewEmbed(updated, applicantText, status, `<@${interaction.user.id}>`);
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${BUTTON_ACCEPT}:${applicationId}`).setLabel('Accept').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(true),
        new ButtonBuilder().setCustomId(`${BUTTON_DECLINE}:${applicationId}`).setLabel('Decline').setEmoji('❌').setStyle(ButtonStyle.Danger).setDisabled(true),
      );

      if (application.channel_id && application.message_id) {
        const channel = await guild.channels.fetch(application.channel_id).catch(() => null);
        const message = channel ? await channel.messages.fetch(application.message_id).catch(() => null) : null;
        if (message) {
          await message.edit({ embeds: [embed], components: [row], allowedMentions: { parse: [] } }).catch(() => {});
        }
      }

      await interaction.reply({ content: `Application #${applicationId} ${status}.`, ephemeral: true }).catch(() => {});

      // Notify the applicant.
      const dmUser = applicant?.user || await interaction.client.users.fetch(application.applicant_id).catch(() => null);
      if (dmUser) {
        await dmUser.send({
          content: `Your moderation application #${applicationId} was **${status}**.`,
          allowedMentions: { parse: [] },
        }).catch(() => {});
      }
      return true;
    }

    return false;
  } catch (error) {
    log.error('application component failed', error);
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: `Application action failed: ${error.message || 'Discord rejected the change.'}` }).catch(() => {});
      } else {
        await interaction.reply({ content: `Application action failed: ${error.message || 'Discord rejected the change.'}`, ephemeral: true }).catch(() => {});
      }
    } catch {}
    return true;
  }
}
