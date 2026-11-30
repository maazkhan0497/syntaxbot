import { ChannelType, PermissionsBitField, SlashCommandBuilder } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import {
  XP_ICONS, XP_ICON_NAMES, changeXP, deleteLevelReward, getXPBalance, getXPSettings,
  listLevelRewards, setLevelReward, updateXPSettings,
} from '../lib/xp.js';
import { buildXPEmbed, xpIconAttachment, xpIconColor } from '../lib/xp-ui.js';

const iconChoices = XP_ICONS.map((value) => ({ name: XP_ICON_NAMES[value], value }));
const isAdmin = (interaction) => interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild);

export const data = slash('xp', 'View XP, configure leveling, or manage XP and rewards')
  .addSubcommand((s) => s.setName('view').setDescription('View your or a member’s XP; Discord requires this subcommand')
    .addUserOption((o) => o.setName('user').setDescription('Member to view (defaults to you)')))
  .addSubcommand((s) => s.setName('config').setDescription('Configure XP earning and activity bonuses')
    .addBooleanOption((o) => o.setName('enabled').setDescription('Enable or pause XP earning'))
    .addIntegerOption((o) => o.setName('cooldown').setDescription('Seconds between eligible messages').setMinValue(10).setMaxValue(3600))
    .addIntegerOption((o) => o.setName('min_xp').setDescription('Minimum random XP per eligible message').setMinValue(1).setMaxValue(1000))
    .addIntegerOption((o) => o.setName('max_xp').setDescription('Maximum random XP per eligible message').setMinValue(1).setMaxValue(1000))
    .addIntegerOption((o) => o.setName('daily_goal').setDescription('Eligible messages needed for the daily bonus').setMinValue(1).setMaxValue(100))
    .addIntegerOption((o) => o.setName('daily_bonus').setDescription('Bonus XP for reaching the daily goal').setMinValue(0).setMaxValue(10000))
    .addChannelOption((o) => o.setName('level_channel').setDescription('Channel where level-up messages are posted')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addBooleanOption((o) => o.setName('level_channel_off').setDescription('Stop posting level-up messages')))
  .addSubcommand((s) => s.setName('add').setDescription('Add XP to a member')
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addIntegerOption((o) => o.setName('amount').setDescription('XP amount').setRequired(true).setMinValue(1).setMaxValue(10000000)))
  .addSubcommand((s) => s.setName('remove').setDescription('Remove XP from a member')
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addIntegerOption((o) => o.setName('amount').setDescription('XP amount').setRequired(true).setMinValue(1).setMaxValue(10000000)))
  .addSubcommand((s) => s.setName('set').setDescription('Set a member’s total XP')
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
    .addIntegerOption((o) => o.setName('amount').setDescription('New total XP').setRequired(true).setMinValue(0).setMaxValue(10000000)))
  .addSubcommand((s) => s.setName('reset').setDescription('Reset a member’s XP to zero')
    .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)))
  .addSubcommandGroup((g) => g.setName('icon').setDescription('Choose or preview the guild XP icon')
    .addSubcommand((s) => s.setName('set').setDescription('Set the icon shown with XP')
      .addStringOption((o) => o.setName('type').setDescription('Icon design').setRequired(true).addChoices(...iconChoices)))
    .addSubcommand((s) => s.setName('preview').setDescription('Preview an XP icon')
      .addStringOption((o) => o.setName('type').setDescription('Icon design').setRequired(true).addChoices(...iconChoices))))
  .addSubcommandGroup((g) => g.setName('reward').setDescription('Set level roles')
    .addSubcommand((s) => s.setName('set').setDescription('Assign a role at a level')
      .addIntegerOption((o) => o.setName('level').setDescription('Level reached').setRequired(true).setMinValue(1).setMaxValue(1000))
      .addRoleOption((o) => o.setName('role').setDescription('Reward role').setRequired(true)))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove a level role reward')
      .addIntegerOption((o) => o.setName('level').setDescription('Level reward to remove').setRequired(true).setMinValue(1).setMaxValue(1000))));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();
    if (!group && sub === 'view') {
      const user = interaction.options.getUser('user') || interaction.user;
      const settings = getXPSettings(interaction.guildId);
      await respond(interaction, { ...buildXPEmbed({ guild: interaction.guild, user, totalXP: getXPBalance(interaction.guildId, user.id), iconType: settings.icon_type, title: 'XP' }), ephemeral: true });
      return;
    }
    if (!isAdmin(interaction)) {
      await respond(interaction, { content: 'You need Manage Server permission to configure XP, change balances, icons, rewards, or boosts.', ephemeral: true });
      return;
    }
    if (group === 'icon') {
      const type = interaction.options.getString('type', true);
      if (sub === 'set') {
        updateXPSettings(interaction.guildId, { icon_type: type });
        const icon = xpIconAttachment(type);
        const selected = embed({ title: `${XP_ICON_NAMES[type]} selected`, description: icon
          ? 'This icon will appear on XP and leveling displays.'
          : 'Selection saved. This icon image is not installed yet; XP commands will show their data without an icon until the image is added.',
        color: xpIconColor(type), author: XP_ICON_NAMES[type] });
        if (icon) selected.setThumbnail('attachment://xp-icon.png');
        await respond(interaction, { content: `XP icon selection saved: **${XP_ICON_NAMES[type]}**.`, ephemeral: true,
          embeds: [selected], files: icon ? [icon] : [] });
      } else {
        const icon = xpIconAttachment(type);
        if (!icon) {
          await respond(interaction, { content: `${XP_ICON_NAMES[type]} image is not installed yet, so there is nothing to preview.`, ephemeral: true });
          return;
        }
        await respond(interaction, { embeds: [embed({ title: `${XP_ICON_NAMES[type]} preview`, description: 'Use `/xp icon set` to select this icon for your server.', color: xpIconColor(type), author: XP_ICON_NAMES[type], thumbnail: 'attachment://xp-icon.png' })], files: [icon], ephemeral: true });
      }
      return;
    }
    if (group === 'reward') {
      const level = interaction.options.getInteger('level', true);
      if (sub === 'set') {
        const role = interaction.options.getRole('role', true);
        const me = interaction.guild.members.me;
        if (role.id === interaction.guildId || role.managed || !me?.permissions.has(PermissionsBitField.Flags.ManageRoles) || me.roles.highest.comparePositionTo(role) <= 0) {
          await respond(interaction, { content: 'I cannot assign that reward role. Give me Manage Roles and place my highest role above it.', ephemeral: true }); return;
        }
        setLevelReward(interaction.guildId, level, role.id);
        await respond(interaction, { content: `Members will receive ${role} when they reach level ${level}.`, ephemeral: true, allowedMentions: { parse: [] } });
      } else {
        const removed = deleteLevelReward(interaction.guildId, level);
        await respond(interaction, { content: removed ? `Removed the level ${level} reward.` : `No role reward was configured for level ${level}.`, ephemeral: true });
      }
      return;
    }
    if (sub === 'config') {
      const settings = getXPSettings(interaction.guildId);
      const patch = {};
      const enabled = interaction.options.getBoolean('enabled');
      const cooldown = interaction.options.getInteger('cooldown');
      const minXP = interaction.options.getInteger('min_xp');
      const maxXP = interaction.options.getInteger('max_xp');
      const dailyGoal = interaction.options.getInteger('daily_goal');
      const dailyBonus = interaction.options.getInteger('daily_bonus');
      const levelChannel = interaction.options.getChannel('level_channel');
      const levelChannelOff = interaction.options.getBoolean('level_channel_off');
      if (enabled !== null) patch.enabled = enabled ? 1 : 0;
      if (cooldown !== null) patch.cooldown_seconds = cooldown;
      if (minXP !== null) patch.min_xp = minXP;
      if (maxXP !== null) patch.max_xp = maxXP;
      if (dailyGoal !== null) patch.daily_goal = dailyGoal;
      if (dailyBonus !== null) patch.daily_bonus = dailyBonus;
      if (levelChannel) patch.level_channel_id = levelChannel.id;
      if (levelChannelOff) patch.level_channel_id = null;
      if ((patch.min_xp ?? settings.min_xp) > (patch.max_xp ?? settings.max_xp)) {
        await respond(interaction, { content: 'Minimum XP cannot be greater than maximum XP.', ephemeral: true }); return;
      }
      const saved = Object.keys(patch).length ? updateXPSettings(interaction.guildId, patch) : settings;
      const icon = xpIconAttachment(saved.icon_type);
      const levelChannelLabel = saved.level_channel_id ? `Level-up messages: <#${saved.level_channel_id}>.` : 'Level-up messages are off.';
      const settingsEmbed = embed({ title: 'XP settings', description: `XP ${saved.enabled ? 'enabled' : 'paused'} · ${saved.min_xp}–${saved.max_xp} XP · ${saved.cooldown_seconds}s cooldown · daily goal ${saved.daily_goal} messages for +${saved.daily_bonus} XP. Icon: ${XP_ICON_NAMES[saved.icon_type]}.\n${levelChannelLabel}${icon ? '' : '\nCustom icon images are not installed yet.'}`, color: xpIconColor(saved.icon_type), author: XP_ICON_NAMES[saved.icon_type], thumbnail: icon ? 'attachment://xp-icon.png' : null });
      await respond(interaction, { embeds: [settingsEmbed], files: icon ? [icon] : [], ephemeral: true });
      return;
    }
    if (['add', 'remove', 'set', 'reset'].includes(sub)) {
      const user = interaction.options.getUser('user', true);
      const amount = sub === 'reset' ? 0 : interaction.options.getInteger('amount', true);
      const total = changeXP(interaction.guildId, user.id, sub, amount);
      const settings = getXPSettings(interaction.guildId);
      const icon = xpIconAttachment(settings.icon_type);
      await respond(interaction, {
        content: `${sub === 'reset' ? 'Reset' : 'Updated'} ${user} to **${total.toLocaleString()} XP**.`,
        embeds: [embed({ title: 'XP balance updated', description: `${user.username} now has **${total.toLocaleString()} XP**.`, color: xpIconColor(settings.icon_type), author: XP_ICON_NAMES[settings.icon_type], thumbnail: icon ? 'attachment://xp-icon.png' : null })],
        files: icon ? [icon] : [], ephemeral: true, allowedMentions: { parse: [] },
      });
    }
  });
}
