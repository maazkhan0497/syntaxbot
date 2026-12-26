import { SlashCommandSubcommandBuilder, ChannelType } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild, embed } from './util.js';
import { cooldownGate } from './guards.js';
import { config } from '../lib/config.js';
import {
  corpusStats,
  effectiveChannelConfig,
  getGuildSettings,
  isPremiumGuild,
  listChannelSettings,
  listFilters,
  updateGuildSettings,
  upsertChannelSettings,
} from '../lib/store.js';
import { limitsFor } from '../lib/premium.js';
import { c, LANGUAGES, languageLabel, t as translate } from '../lib/i18n.js';
import { timeLeft } from './util.js';
import { isBotPaused, setBotPaused } from '../lib/stop.js';

const messages = {
  en: {
    needManage: 'You need **Manage Server** to change the configuration.',
    saved: 'Updated **{key}** to `{value}`.',
    unknown: 'Unknown setting. Available: autogen_every, interval, read, mentions, links, reset.',
    reset: 'Server configuration restored to defaults. Learned messages were kept.',
    title: 'Server configuration',
    premiumUntil: 'Premium',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    saved: 'Параметр **{key}** теперь `{value}`.',
    unknown: 'Неизвестный параметр. Доступно: autogen_every, interval, read, mentions, links, reset.',
    reset: 'Настройки сброшены. Выученные сообщения сохранены.',
    title: 'Настройки сервера',
    premiumUntil: 'Premium',
  },
};

const view = new SlashCommandSubcommandBuilder().setName('view').setDescription('Show the current configuration');

const set = new SlashCommandSubcommandBuilder()
  .setName('set')
  .setDescription('Change a configuration value')
  .addStringOption((option) =>
    option
      .setName('key')
      .setDescription('Setting name')
      .setRequired(true)
      .addChoices(
        { name: 'autogen_every (messages between posts)', value: 'autogen_every' },
        { name: 'interval (minutes, 0 = off)', value: 'interval' },
        { name: 'read (learn messages at all)', value: 'read' },
        { name: 'mentions (allow mentions in output)', value: 'mentions' },
        { name: 'links (allow links in output)', value: 'links' },
      ),
  )
  .addStringOption((option) => option.setName('value').setDescription('New value').setRequired(true).setMaxLength(60));

const reset = new SlashCommandSubcommandBuilder().setName('reset').setDescription('Reset all server settings to defaults');

const language = new SlashCommandSubcommandBuilder()
  .setName('language')
  .setDescription('Change the language of bot responses')
  .addStringOption((option) => option
    .setName('language')
    .setDescription('Language to use')
    .setRequired(true)
    .addChoices(...LANGUAGES.map((entry) => ({ name: entry.label, value: entry.code }))));

const mentions = new SlashCommandSubcommandBuilder()
  .setName('mentions')
  .setDescription('Allow or forbid mentions in generated content')
  .addBooleanOption((option) => option.setName('enabled').setDescription('Leave empty to flip the current value'));

const links = new SlashCommandSubcommandBuilder()
  .setName('links')
  .setDescription('Allow or neutralise links in generated content')
  .addBooleanOption((option) => option.setName('enabled').setDescription('Leave empty to flip the current value'));

const simple = new SlashCommandSubcommandBuilder()
  .setName('simple')
  .setDescription('Simple mode: show only a small clean list of slash commands')
  .addBooleanOption((option) =>
    option.setName('enabled').setDescription('On = only the simple command list. Off = full bot').setRequired(true),
  );

const ai = new SlashCommandSubcommandBuilder()
  .setName('ai')
  .setDescription('Pause or resume the bot\'s AI/chat replies in this server')
  .addBooleanOption((option) =>
    option.setName('enabled').setDescription('Turn AI replies on (true) or off (false)').setRequired(true),
  );

const tickets = new SlashCommandSubcommandBuilder()
  .setName('tickets')
  .setDescription('Configure ticket logging and support tickets')
  .addChannelOption((option) =>
    option.setName('log_channel').setDescription('Channel where staff ticket logs are posted').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addChannelOption((option) =>
    option.setName('category').setDescription('Category for new support ticket channels').addChannelTypes(ChannelType.GuildCategory),
  )
  .addRoleOption((option) =>
    option.setName('support_role').setDescription('Role pinged in new tickets'),
  )
  .addIntegerOption((option) =>
    option.setName('max_per_user').setDescription('Max open tickets per member (1-10)').setMinValue(1).setMaxValue(10),
  )
  .addStringOption((option) =>
    option.setName('naming').setDescription('Ticket channel name template, use {user}').setMaxLength(40),
  )
  .addStringOption((option) =>
    option.setName('questions').setDescription('Comma-separated intake questions (max 5)').setMaxLength(500),
  )
  .addStringOption((option) =>
    option.setName('claim_mode').setDescription('Claim mode: view-reply, view-only, claimer-only').addChoices(
      { name: 'view-reply', value: 'view-reply' },
      { name: 'view-only', value: 'view-only' },
      { name: 'claimer-only-view', value: 'claimer-only-view' },
    ),
  )
  .addIntegerOption((option) =>
    option.setName('autoclose_hours').setDescription('Auto-close after N hours of inactivity (0 = off)').setMinValue(0).setMaxValue(720),
  )
  .addBooleanOption((option) =>
    option.setName('rating').setDescription('Ask for a rating after close'),
  )
  .addBooleanOption((option) =>
    option.setName('transcripts').setDescription('Post transcripts to the log channel'),
  );

const channel = new SlashCommandSubcommandBuilder()
  .setName('channel')
  .setDescription('Configure a single channel')
  .addChannelOption((option) =>
    option.setName('channel').setDescription('Channel to configure').setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
  )
  .addStringOption((option) =>
    option
      .setName('key')
      .setDescription('Setting')
      .setRequired(true)
      .addChoices(
        { name: 'read_enabled', value: 'read_enabled' },
        { name: 'autogen_enabled', value: 'autogen_enabled' },
        { name: 'default (inherit from server)', value: 'default' },
      ),
  )
  .addBooleanOption((option) => option.setName('value').setDescription('On or off').setRequired(true));

export const data = slash('config', 'View and change bot configuration')
  .addSubcommand(view)
  .addSubcommand(set)
  .addSubcommand(reset)
  .addSubcommand(channel)
  .addSubcommand(ai)
  .addSubcommand(tickets)
  .addSubcommand(mentions)
  .addSubcommand(links)
  .addSubcommand(language)
  .addSubcommand(simple);

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => translate(lang, messages, key, vars);
  await safeExecute(
    interaction,
    async () => {
      const sub = interaction.options.getSubcommand();

      if (sub === 'language') {
        const module = await import('./language.js');
        await module.execute(interaction);
        return;
      }

      if (sub === 'mentions' || sub === 'links') {
        const module = await import(sub === 'mentions' ? './togglementions.js' : './togglelinks.js');
        await module.execute(interaction);
        return;
      }

      if (sub === 'view') {
        const settings = getGuildSettings(interaction.guildId);
        let ticketLogChannel = '—';
        let ticketCategory = '—';
        let ticketSupportRole = '—';
        let ticketMax = '—';
        let ticketNaming = '—';
        try {
          const { getStaffSettings } = await import('../lib/staff.js');
          const ss = getStaffSettings(interaction.guildId);
          if (ss?.log_channel_id) ticketLogChannel = `<#${ss.log_channel_id}>`;
          if (ss?.ticket_category_id) ticketCategory = `<#${ss.ticket_category_id}>`;
          if (ss?.ticket_support_role_id) ticketSupportRole = `<@&${ss.ticket_support_role_id}>`;
          if (ss?.ticket_max_per_user) ticketMax = String(ss.ticket_max_per_user);
          if (ss?.ticket_naming) ticketNaming = ss.ticket_naming;
        } catch {}

        const premium = isPremiumGuild(interaction.guildId);
        const stats = corpusStats(interaction.guildId);
        const channels = listChannelSettings(interaction.guildId);
        const fields = [
          { name: 'Prefix', value: settings.prefix ? `\`${settings.prefix}\`` : '—', inline: true },
          { name: c(lang, 'language'), value: languageLabel(settings.language), inline: true },
          {
            name: t('premiumUntil'),
            value: premium ? timeLeft(settings.premium_until) : c(lang, 'free'),
            inline: true,
          },
          { name: 'Reading', value: settings.read_enabled ? c(lang, 'on') : c(lang, 'off'), inline: true },
          { name: 'Autogen', value: settings.autogen_enabled ? c(lang, 'on') : c(lang, 'off'), inline: true },
          { name: 'Autogen every', value: `${settings.autogen_every} msgs`, inline: true },
          {
            name: 'Interval',
            value: settings.interval_min
              ? `${settings.interval_min}–${settings.interval_max || settings.interval_min} min`
              : '—',
            inline: true,
          },
          { name: 'Mentions', value: settings.mentions_enabled ? c(lang, 'on') : c(lang, 'off'), inline: true },
          { name: 'Links', value: settings.links_enabled ? c(lang, 'on') : c(lang, 'off'), inline: true },
          { name: 'Simple mode', value: settings.simple_mode || config.simpleMode ? c(lang, 'on') : c(lang, 'off'), inline: true },
          { name: 'AI replies', value: isBotPaused(interaction.guildId) ? 'Paused' : 'Running', inline: true },
          { name: 'Ticket log channel', value: ticketLogChannel, inline: true },
          { name: 'Ticket category', value: ticketCategory, inline: true },
          { name: 'Ticket support role', value: ticketSupportRole, inline: true },
          { name: 'Ticket max/user', value: ticketMax, inline: true },
          { name: 'Ticket naming', value: ticketNaming, inline: true },
          {
            name: 'Corpus',
            value: `${stats.messages} messages · ${stats.transitions} transitions · ${stats.images} images`,
          },
          { name: 'Custom filters', value: `${listFilters(interaction.guildId).length} / ${limitsFor(premium).maxFilters}` },
          { name: 'Channel overrides', value: channels.length ? `${channels.length} configured` : '—' },
        ];
        await respond(interaction, {
          embeds: [embed({ title: t('title'), color: config.colors.brand, fields })],
          ephemeral: true,
        });
        return;
      }

      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: t('needManage'), ephemeral: true });
        return;
      }
      if (!(await cooldownGate(interaction, 'config', lang))) return;

      if (sub === 'simple') {
        const enabled = Boolean(interaction.options.getBoolean('enabled', true));
        updateGuildSettings(interaction.guildId, { simple_mode: enabled ? 1 : 0 });
        let registered = null;
        try {
          const { commandsForGuild } = await import('./index.js');
          const payload = commandsForGuild(interaction.guildId);
          if (interaction.guild) {
            await interaction.guild.commands.set(payload);
            registered = payload.length;
          }
        } catch {
          // The setting is saved. Discord will get the new list on the next start.
        }
        const forced = config.simpleMode;
        const fields = [];
        if (enabled) {
          fields.push({
            name: 'Kept commands',
            value: '`/help` · `/balance` `/daily` `/work` `/give` `/shop` `/inventory` · `/ban` `/kick` `/warn` `/timeout` · `/welcome` `/role` · `/ticket` `/tickethelp` · `/protection` · `/rank` `/xp` `/xpleaderboard` · `/config`',
          });
          fields.push({ name: 'Typed commands', value: 'Off. Members use slash commands only.' });
        }
        if (forced) {
          fields.push({ name: 'Note', value: 'SIMPLE_MODE=true in the bot settings keeps simple mode on for every server.' });
        }
        await respond(interaction, {
          embeds: [
            embed({
              title: enabled ? 'Simple mode is on' : 'Simple mode is off',
              color: config.colors.brand,
              description: enabled
                ? `This server now shows **${registered ?? 'only the core'}** slash commands. Use \`/help\` to see the clean list.`
                : 'The full command list is back. Typed commands work again.',
              fields,
            }),
          ],
          ephemeral: true,
        });
        return;
      }

      if (sub === 'ai') {
        const enabled = interaction.options.getBoolean('enabled', true);
        setBotPaused(interaction.guildId, !enabled);
        await respond(interaction, {
          content: enabled
            ? '✅ AI responses resumed in this server.'
            : '🛑 AI responses paused in this server. Slash commands, XP and learning keep working.',
          ephemeral: true,
        });
        return;
      }

      if (sub === 'tickets') {
        const logChannel = interaction.options.getChannel('log_channel');
        const category = interaction.options.getChannel('category');
        const supportRole = interaction.options.getRole('support_role');
        const maxPerUser = interaction.options.getInteger('max_per_user');
        const naming = interaction.options.getString('naming');
        const questions = interaction.options.getString('questions');
        const claimMode = interaction.options.getString('claim_mode');
        const autocloseHours = interaction.options.getInteger('autoclose_hours');
        const rating = interaction.options.getBoolean('rating');
        const transcripts = interaction.options.getBoolean('transcripts');
        const { updateStaffSettings } = await import('../lib/staff.js');
        const patch = {};
        if (logChannel) patch.log_channel_id = logChannel.id;
        if (category) patch.ticket_category_id = category.id;
        if (supportRole) patch.ticket_support_role_id = supportRole.id;
        if (maxPerUser !== null) patch.ticket_max_per_user = maxPerUser;
        if (naming) patch.ticket_naming = naming;
        if (questions !== null) patch.ticket_questions = JSON.stringify(questions.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 5));
        if (claimMode) patch.ticket_claim_mode = claimMode;
        if (autocloseHours !== null) patch.ticket_autoclose_hours = autocloseHours;
        if (rating !== null) patch.ticket_rating_enabled = rating ? 1 : 0;
        if (transcripts !== null) patch.ticket_transcripts_enabled = transcripts ? 1 : 0;
        if (Object.keys(patch).length === 0) {
          await respond(interaction, { content: 'No change: pass at least one option.', ephemeral: true });
          return;
        }
        updateStaffSettings(interaction.guildId, patch);
        const parts = [];
        if (logChannel) parts.push(`log channel → ${logChannel}`);
        if (category) parts.push(`category → ${category}`);
        if (supportRole) parts.push(`support role → ${supportRole}`);
        if (maxPerUser !== null) parts.push(`max per user → ${maxPerUser}`);
        if (naming) parts.push(`naming → ${naming}`);
        if (questions !== null) parts.push(`questions → ${questions}`);
        if (claimMode) parts.push(`claim mode → ${claimMode}`);
        if (autocloseHours !== null) parts.push(`autoclose → ${autocloseHours}h`);
        if (rating !== null) parts.push(`rating → ${rating}`);
        if (transcripts !== null) parts.push(`transcripts → ${transcripts}`);
        await respond(interaction, { content: `Ticket settings updated: ${parts.join(', ')}.`, ephemeral: true });
        return;
      }

      if (sub === 'reset') {
        updateGuildSettings(interaction.guildId, {
          prefix: '!',
          language: 'en',
          read_enabled: 1,
          autogen_enabled: 0,
          autogen_every: 120,
          autogen_types: '["text"]',
          interval_min: 0,
          interval_max: 0,
          randomize_interval: 0,
          event_types: '[]',
          mentions_enabled: 1,
          links_enabled: 1,
        });
        await respond(interaction, { content: t('reset'), ephemeral: true });
        return;
      }

      if (sub === 'channel') {
        const channel = interaction.options.getChannel('channel', true);
        const key = interaction.options.getString('key', true);
        const value = interaction.options.getBoolean('value', true);
        if (key === 'default') {
          // Drop the row so every field inherits from the guild again.
          const { getDb } = await import('../lib/db.js');
          getDb().prepare('DELETE FROM channels WHERE guild_id = ? AND channel_id = ?').run(interaction.guildId, channel.id);
          await respond(interaction, { content: `Channel override removed for <#${channel.id}>.`, ephemeral: true });
          return;
        }
        upsertChannelSettings(interaction.guildId, channel.id, { [key]: value ? 1 : 0 });
        await respond(interaction, {
          content: t('saved', { key: `${key} for #${channel.name}`, value: value ? 'on' : 'off' }),
          ephemeral: true,
        });
        return;
      }

      // set
      const key = interaction.options.getString('key', true);
      const raw = interaction.options.getString('value', true)?.trim().toLowerCase();
      const premium = isPremiumGuild(interaction.guildId);
      const limits = limitsFor(premium);

      if (key === 'autogen_every') {
        const every = Number.parseInt(raw, 10);
        if (!Number.isFinite(every) || every < limits.minAutogenEvery || every > 10000) {
          await respond(interaction, {
            content: c(lang, 'invalidNumber', { value: raw, min: limits.minAutogenEvery, max: 10000 }),
            ephemeral: true,
          });
          return;
        }
        updateGuildSettings(interaction.guildId, { autogen_every: every });
        await respond(interaction, { content: t('saved', { key, value: every }), ephemeral: true });
        return;
      }
      if (key === 'interval') {
        const minutes = Number.parseInt(raw, 10);
        if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) {
          await respond(interaction, { content: c(lang, 'invalidNumber', { value: raw, min: 0, max: 1440 }), ephemeral: true });
          return;
        }
        if (minutes > 0 && minutes < limits.minIntervalMinutes) {
          await respond(interaction, {
            content: `Minimum interval is ${limits.minIntervalMinutes} minutes on your plan.`,
            ephemeral: true,
          });
          return;
        }
        updateGuildSettings(interaction.guildId, { interval_min: minutes, interval_max: minutes });
        await respond(interaction, { content: t('saved', { key, value: minutes }), ephemeral: true });
        return;
      }
      if (['read', 'mentions', 'links'].includes(key)) {
        const truthy = ['on', 'true', 'yes', '1', 'enable', 'enabled'].includes(raw);
        const falsy = ['off', 'false', 'no', '0', 'disable', 'disabled'].includes(raw);
        if (!truthy && !falsy) {
          await respond(interaction, { content: 'Value must be `on` or `off`.', ephemeral: true });
          return;
        }
        const column = { read: 'read_enabled', mentions: 'mentions_enabled', links: 'links_enabled' }[key];
        updateGuildSettings(interaction.guildId, { [column]: truthy ? 1 : 0 });
        await respond(interaction, { content: t('saved', { key, value: truthy ? 'on' : 'off' }), ephemeral: true });
        return;
      }

      await respond(interaction, { content: t('unknown'), ephemeral: true });
    },
    lang,
  );
}
