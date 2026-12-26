import {
  ActionRowBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { staffHelpPayload } from '../lib/staff-help.js';
import {
  DEFAULT_PROMOTION_TEMPLATE, QUOTA_METRICS, TEMPLATE_PLACEHOLDERS,
  getStaffSettings, listStaffRanks, removeStaffRank, renderPromotionTemplate, setStaffRank, updateStaffSettings,
} from '../lib/staff.js';
import { evaluateQuotaPeriod, recentStrikes } from '../lib/staff-quota.js';
import { buildPermissionReport, permissionReportEmbed } from '../lib/permission-report.js';

const PREVIEW_VALUES = {
  member: '@member',
  memberName: 'member',
  memberId: '000000000000000000',
  promotedBy: '@manager',
  promotedByName: 'manager',
  previousRank: '@Senior Moderator',
  newRank: '@Head Moderator',
  removedRoles: '@Senior Moderator',
  reason: 'Good performance and dedication',
  server: 'Server',
  date: '<t:0:D>',
};

function normalizedRoleName(name) {
  return String(name || '').normalize('NFKC').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
}

function isOwnerRoleName(name) {
  const normalized = normalizedRoleName(name);
  return normalized === 'owner' || normalized === 'co owner'
    || normalized === 'server owner' || normalized === 'owner role';
}

/** Staff roles exactly as Discord orders them in the role list. */
function staffHierarchyRoles(guild, ranks, settings) {
  const roles = new Map();
  for (const rank of ranks) {
    const role = guild.roles.cache.get(rank.role_id);
    if (role) roles.set(role.id, role);
  }
  for (const role of guild.roles.cache.values()) {
    if (role.id === guild.id) continue;
    if (role.id === settings.owner_role_id || role.id === settings.coowner_role_id || isOwnerRoleName(role.name)) {
      roles.set(role.id, role);
    }
  }
  return [...roles.values()].sort((a, b) => b.position - a.position || a.name.localeCompare(b.name));
}

export const data = slash('staff', 'Configure staff promotions, the announcement message and the rank ladder')
  .addSubcommand((s) => s.setName('info').setDescription('Show the staff help panel with moderation commands and boost info'))
  .addSubcommand((s) => s.setName('perms').setDescription('Show your staff or member permissions and what you can do'))
  .addSubcommand((s) => s.setName('config').setDescription('Set announcement/log channels, defaults and strike settings')
    .addChannelOption((o) => o.setName('announcement_channel').setDescription('Where promotions are announced'))
    .addChannelOption((o) => o.setName('log_channel').setDescription('Private channel for promotion, demotion and strike logs'))
    .addBooleanOption((o) => o.setName('announce').setDescription('Announce promotions by default'))
    .addBooleanOption((o) => o.setName('ping').setDescription('Ping the promoted member by default'))
    .addBooleanOption((o) => o.setName('strikes_enabled').setDescription('Automatically issue quota strikes after each period'))
    .addRoleOption((o) => o.setName('owner_role').setDescription('Role treated as Owner (exempt from quotas and strikes)'))
    .addRoleOption((o) => o.setName('coowner_role').setDescription('Role treated as Co-Owner (exempt from quotas and strikes)')))
  .addSubcommandGroup((g) => g.setName('message').setDescription('View or edit the promotion announcement message')
    .addSubcommand((s) => s.setName('view').setDescription('Show the current template and its placeholders'))
    .addSubcommand((s) => s.setName('edit').setDescription('Edit the template in a popup'))
    .addSubcommand((s) => s.setName('reset').setDescription('Restore the default template')))
  .addSubcommandGroup((g) => g.setName('rank').setDescription('Manage the staff rank ladder and quota targets')
    .addSubcommand((s) => s.setName('set').setDescription('Add or update a rank')
      .addRoleOption((o) => o.setName('role').setDescription('Discord role for this rank').setRequired(true))
      .addStringOption((o) => o.setName('label').setDescription('Display name for the rank'))
      .addIntegerOption((o) => o.setName('position').setDescription('Ladder order, higher is more senior').setMinValue(0).setMaxValue(100))
      .addIntegerOption((o) => o.setName('weekly').setDescription('Weekly message quota (0 disables)').setMinValue(0).setMaxValue(100000))
      .addIntegerOption((o) => o.setName('monthly').setDescription('Monthly message quota (0 disables)').setMinValue(0).setMaxValue(1000000))
      .addIntegerOption((o) => o.setName('monthly_tickets').setDescription('Monthly support-ticket quota (0 disables)').setMinValue(0).setMaxValue(100000))
      .addIntegerOption((o) => o.setName('weekly_invites').setDescription('Verified invites per week (0 disables)').setMinValue(0).setMaxValue(1000))
      .addStringOption((o) => o.setName('metric').setDescription('What the quota counts')
        .addChoices({ name: 'Messages sent', value: 'messages' }, { name: 'XP earned', value: 'xp' })))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove a rank from the ladder')
      .addRoleOption((o) => o.setName('role').setDescription('Rank role to remove').setRequired(true)))
    .addSubcommand((s) => s.setName('list').setDescription('Show staff roles in Discord’s role order, highest to lowest')))
  .addSubcommandGroup((g) => g.setName('quota').setDescription('Evaluate quotas and review strikes')
    .addSubcommand((s) => s.setName('check').setDescription('Check a completed period and issue strikes for missed duties')
      .addStringOption((o) => o.setName('period').setDescription('Which completed period to check')
        .addChoices({ name: 'Last week (messages + invites)', value: 'weekly' }, { name: 'Last month (messages + tickets)', value: 'monthly' }))
      .addBooleanOption((o) => o.setName('dry_run').setDescription('Only show who would be struck, do not record anything')))
    .addSubcommand((s) => s.setName('strikes').setDescription('Show the most recent staff strikes')))
  .addSubcommandGroup((g) => g.setName('stats').setDescription('Moderation statistics: warns, kicks, bans, timeouts and jails')
    .addSubcommand((s) => s.setName('view').setDescription('Show 7-day, 14-day and all-time moderation totals'))
    .addSubcommand((s) => s.setName('record').setDescription('Record a moderation action for the statistics')
      .addStringOption((o) => o.setName('action').setDescription('Action to record').setRequired(true)
        .addChoices(
          { name: 'Warned', value: 'warned' },
          { name: 'Kicked', value: 'kicked' },
          { name: 'Banned', value: 'banned' },
          { name: 'Unbanned', value: 'unbanned' },
          { name: 'Timed out', value: 'timed_out' },
          { name: 'Jailed', value: 'jailed' },
        ))
      .addUserOption((o) => o.setName('user').setDescription('Member the action concerns').setRequired(true))));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId;

    // Moderation statistics live in their own module and answer for themselves.
    if (group === 'stats') {
      const module = await import('./modstats.js');
      await module.execute(interaction);
      return;
    }

    // The staff hierarchy is reference information and is public; everything
    // that changes staff settings, quotas or strikes stays behind Manage Server.
    const publicView = (group === 'rank' && sub === 'list') || sub === 'info' || sub === 'perms';

    if (sub === 'info') {
      await respond(interaction, staffHelpPayload(interaction.guild));
      return;
    }
    if (sub === 'perms') {
      const report = buildPermissionReport({
        guild: interaction.guild,
        member: interaction.member,
        memberPermissions: interaction.memberPermissions,
      });
      await respond(interaction, {
        embeds: [permissionReportEmbed(report)],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }
    if (!publicView && !canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server to configure the staff team.', ephemeral: true });
      return;
    }

    if (sub === 'config') {
      const patch = {};
      const announcement = interaction.options.getChannel('announcement_channel');
      const log = interaction.options.getChannel('log_channel');
      const announce = interaction.options.getBoolean('announce');
      const ping = interaction.options.getBoolean('ping');
      const strikes = interaction.options.getBoolean('strikes_enabled');
      const ownerRole = interaction.options.getRole('owner_role');
      const coownerRole = interaction.options.getRole('coowner_role');
      if (announcement) patch.announcement_channel_id = announcement.id;
      if (log) patch.log_channel_id = log.id;
      if (announce !== null) patch.announce_default = announce ? 1 : 0;
      if (ping !== null) patch.ping_default = ping ? 1 : 0;
      if (strikes !== null) patch.strikes_enabled = strikes ? 1 : 0;
      if (ownerRole) patch.owner_role_id = ownerRole.id;
      if (coownerRole) patch.coowner_role_id = coownerRole.id;
      const saved = Object.keys(patch).length ? updateStaffSettings(guildId, patch) : getStaffSettings(guildId);

      await respond(interaction, {
        embeds: [embed({
          title: 'Staff settings',
          description: [
            `Announcement channel: ${saved.announcement_channel_id ? `<#${saved.announcement_channel_id}>` : 'not set'}`,
            `Log channel: ${saved.log_channel_id ? `<#${saved.log_channel_id}>` : 'not set'}`,
            `Announce by default: ${saved.announce_default ? 'yes' : 'no'}`,
            `Ping by default: ${saved.ping_default ? 'yes' : 'no'}`,
            `Automatic quota strikes: ${saved.strikes_enabled ? 'on' : 'off'}`,
            `Owner role: ${saved.owner_role_id ? `<@&${saved.owner_role_id}>` : 'server owner only'}`,
            `Co-Owner role: ${saved.coowner_role_id ? `<@&${saved.coowner_role_id}>` : 'not set'}`,
            'Owner and Co-Owner are always exempt from quotas and strikes.',
          ].join('\n'),
          color: config.colors.brand,
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (group === 'message') {
      if (sub === 'edit') {
        const current = getStaffSettings(guildId);
        const modal = new ModalBuilder()
          .setCustomId('staff:template')
          .setTitle('Promotion announcement template');
        modal.addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('template')
            .setLabel('Message (placeholders in {braces})')
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(3800)
            .setRequired(true)
            .setValue(String(current.message_template).slice(0, 3800)),
        ));
        await interaction.showModal(modal);
        const submitted = await interaction.awaitModalSubmit({
          time: 120_000,
          filter: (modalInteraction) => modalInteraction.customId === 'staff:template'
            && modalInteraction.user.id === interaction.user.id,
        }).catch(() => null);
        if (!submitted) return;
        await submitted.deferReply({ flags: MessageFlags.Ephemeral });
        updateStaffSettings(guildId, { message_template: submitted.fields.getTextInputValue('template') });
        const saved = getStaffSettings(guildId);
        await respond(submitted, {
          embeds: [embed({
            title: 'Template saved',
            description: renderPromotionTemplate(saved.message_template, PREVIEW_VALUES).slice(0, 4096),
            color: config.colors.success,
            footer: 'Preview uses placeholder sample values',
          })],
          ephemeral: true,
        });
        return;
      }

      if (sub === 'reset') {
        updateStaffSettings(guildId, { message_template: null });
        const saved = getStaffSettings(guildId);
        await respond(interaction, {
          embeds: [embed({
            title: 'Template reset',
            description: renderPromotionTemplate(saved.message_template, PREVIEW_VALUES).slice(0, 4096),
            color: config.colors.success,
          })],
          ephemeral: true,
        });
        return;
      }

      const saved = getStaffSettings(guildId);
      const isDefault = saved.message_template === DEFAULT_PROMOTION_TEMPLATE;
      await respond(interaction, {
        embeds: [embed({
          title: 'Promotion announcement template',
          description: `\`\`\`\n${String(saved.message_template).slice(0, 3500)}\n\`\`\`\nPlaceholders: ${TEMPLATE_PLACEHOLDERS.map((key) => `\`{${key}}\``).join(', ')}`,
          color: config.colors.brand,
          footer: isDefault ? 'Default template — /staff message edit to customise' : 'Custom template',
        })],
        ephemeral: true,
      });
      return;
    }

    if (group === 'quota') {
      if (sub === 'strikes') {
        const strikes = recentStrikes(guildId, 10);
        await respond(interaction, {
          embeds: [embed({
            title: 'Recent staff strikes',
            description: strikes.length
              ? strikes.map((strike) => `<@${strike.user_id}> · **${strike.period_kind} ${strike.period_start} → ${strike.period_end}** · strike #${strike.strike_number}\n${strike.reason}`).join('\n\n')
              : 'No strikes have been issued.',
            color: strikes.length ? config.colors.danger : config.colors.brand,
            footer: 'One strike per member per period is enforced by the database',
          })],
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }

      const kind = interaction.options.getString('period') || 'weekly';
      const dryRun = interaction.options.getBoolean('dry_run') ?? false;
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await evaluateQuotaPeriod(interaction.guild, {
        kind,
        dryRun,
        // A manual check is an explicit administrator action, so it still runs
        // when the automatic scheduler is turned off.
        refresh: true,
        issuedBy: interaction.user.id,
      });
      const lines = [
        `Checked **${result.checked}** eligible member(s) for the completed **${kind}** period.`,
        result.period ? `Period: ${result.period.startDay} → ${result.period.endDay}` : null,
        result.disabled ? 'Automatic strikes are turned off in `/staff config`.' : null,
        result.issued.length ? `**Issued ${result.issued.length} strike(s).**` : (dryRun ? `**${result.failures.length} member(s) would receive a strike.**` : 'No new strikes were issued (nothing missed, or already struck for this period).'),
        result.unverifiedInvites ? 'Invite data could not be verified, so invite failures were not counted.' : null,
        '',
        ...result.failures.slice(0, 20).map((failure) => `<@${failure.member.id}> · ${failure.label} · ${failure.reason}`),
      ].filter(Boolean);
      if (result.failures.length > 20) lines.push(`…and ${result.failures.length - 20} more.`);
      await respond(interaction, {
        embeds: [embed({
          title: dryRun ? 'Quota check (dry run)' : 'Quota check',
          description: lines.join('\n').slice(0, 4096),
          color: result.failures.length ? config.colors.warn : config.colors.success,
          footer: dryRun ? 'Nothing was recorded' : 'Strikes are recorded once per period and posted to the log channel',
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (group === 'rank') {
      if (sub === 'set') {
        const role = interaction.options.getRole('role', true);
        if (role.id === interaction.guildId) {
          await respond(interaction, { content: 'The @everyone role cannot be a staff rank.', ephemeral: true });
          return;
        }
        if (role.managed) {
          await respond(interaction, { content: `${role.name} is managed by an integration and cannot be a staff rank.`, ephemeral: true });
          return;
        }
        const ranks = listStaffRanks(guildId);
        const existing = ranks.find((rank) => rank.role_id === role.id);
        const metric = interaction.options.getString('metric') || existing?.quota_metric || 'messages';
        if (!QUOTA_METRICS.includes(metric)) {
          await respond(interaction, { content: 'Unknown quota metric.', ephemeral: true });
          return;
        }
        setStaffRank(guildId, {
          roleId: role.id,
          label: interaction.options.getString('label') || existing?.label || role.name,
          position: interaction.options.getInteger('position') ?? existing?.position ?? 0,
          weeklyQuota: interaction.options.getInteger('weekly') ?? existing?.weekly_quota ?? 0,
          monthlyQuota: interaction.options.getInteger('monthly') ?? existing?.monthly_quota ?? 0,
          monthlyTicketQuota: interaction.options.getInteger('monthly_tickets') ?? existing?.monthly_ticket_quota ?? 0,
          weeklyInviteQuota: interaction.options.getInteger('weekly_invites') ?? existing?.weekly_invite_quota ?? 2,
          metric,
        });
        const saved = listStaffRanks(guildId).find((rank) => rank.role_id === role.id);
        await respond(interaction, {
          content: `Saved **${saved.label}** · position ${saved.position} · weekly ${saved.weekly_quota} messages · monthly ${saved.monthly_quota} messages · monthly ${saved.monthly_ticket_quota} tickets · weekly ${saved.weekly_invite_quota} invites · counts ${saved.quota_metric}.`,
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }

      if (sub === 'remove') {
        const role = interaction.options.getRole('role', true);
        const removed = removeStaffRank(guildId, role.id);
        await respond(interaction, {
          content: removed ? `Removed ${role.name} from the staff ladder.` : `${role.name} is not on the staff ladder.`,
          ephemeral: true,
          allowedMentions: { parse: [] },
        });
        return;
      }

      const ranks = listStaffRanks(guildId);
      const settings = getStaffSettings(guildId);
      const hierarchy = staffHierarchyRoles(interaction.guild, ranks, settings);
      await respond(interaction, {
        embeds: [embed({
          title: 'Staff ranks',
          description: hierarchy.length
            ? hierarchy.map((role, index) => `**${index + 1}.** ${role.toString()}`).join('\n')
            : 'No staff roles are configured.',
          color: config.colors.brand,
        })],
        allowedMentions: { parse: [] },
      });
    }
  });
}
