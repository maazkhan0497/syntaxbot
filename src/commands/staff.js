import {
  ActionRowBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import {
  DEFAULT_PROMOTION_TEMPLATE, QUOTA_METRICS, TEMPLATE_PLACEHOLDERS,
  getStaffSettings, listStaffRanks, removeStaffRank, renderPromotionTemplate, setStaffRank, updateStaffSettings,
} from '../lib/staff.js';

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

function rankLabel(rank, guild) {
  return rank.label || guild.roles.cache.get(rank.role_id)?.name || 'Staff';
}

export const data = slash('staff', 'Configure staff promotions, the announcement message and the rank ladder')
  .addSubcommand((s) => s.setName('config').setDescription('Set the announcement and log channels')
    .addChannelOption((o) => o.setName('announcement_channel').setDescription('Where promotions are announced'))
    .addChannelOption((o) => o.setName('log_channel').setDescription('Private channel that receives promotion logs'))
    .addBooleanOption((o) => o.setName('announce').setDescription('Announce promotions by default'))
    .addBooleanOption((o) => o.setName('ping').setDescription('Ping the promoted member by default')))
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
      .addStringOption((o) => o.setName('metric').setDescription('What the quota counts')
        .addChoices({ name: 'Messages sent', value: 'messages' }, { name: 'XP earned', value: 'xp' })))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove a rank from the ladder')
      .addRoleOption((o) => o.setName('role').setDescription('Rank role to remove').setRequired(true)))
    .addSubcommand((s) => s.setName('list').setDescription('Show the ladder and quota targets')));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server to configure the staff team.', ephemeral: true });
      return;
    }

    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId;

    if (sub === 'config') {
      const patch = {};
      const announcement = interaction.options.getChannel('announcement_channel');
      const log = interaction.options.getChannel('log_channel');
      const announce = interaction.options.getBoolean('announce');
      const ping = interaction.options.getBoolean('ping');
      if (announcement) patch.announcement_channel_id = announcement.id;
      if (log) patch.log_channel_id = log.id;
      if (announce !== null) patch.announce_default = announce ? 1 : 0;
      if (ping !== null) patch.ping_default = ping ? 1 : 0;
      const saved = Object.keys(patch).length ? updateStaffSettings(guildId, patch) : getStaffSettings(guildId);

      await respond(interaction, {
        embeds: [embed({
          title: 'Staff settings',
          description: [
            `Announcement channel: ${saved.announcement_channel_id ? `<#${saved.announcement_channel_id}>` : 'not set'}`,
            `Log channel: ${saved.log_channel_id ? `<#${saved.log_channel_id}>` : 'not set'}`,
            `Announce by default: ${saved.announce_default ? 'yes' : 'no'}`,
            `Ping by default: ${saved.ping_default ? 'yes' : 'no'}`,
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
          metric,
        });
        const saved = listStaffRanks(guildId).find((rank) => rank.role_id === role.id);
        await respond(interaction, {
          content: `Saved **${saved.label}** · position ${saved.position} · weekly ${saved.weekly_quota} messages · monthly ${saved.monthly_quota} messages · monthly ${saved.monthly_ticket_quota} tickets · counts ${saved.quota_metric}.`,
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
      await respond(interaction, {
        embeds: [embed({
          title: 'Staff rank ladder',
          description: ranks.length
            ? ranks.map((rank) => `**${rank.position}.** ${rankLabel(rank, interaction.guild)} · weekly ${rank.weekly_quota} msgs · monthly ${rank.monthly_quota} msgs · monthly ${rank.monthly_ticket_quota} tickets · ${rank.quota_metric}`).join('\n')
            : 'No ranks configured yet. Use `/staff rank set` to add one, then `/promote` and `/staffquota` can use it.',
          color: config.colors.brand,
          footer: 'Higher position = more senior rank',
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
    }
  });
}
