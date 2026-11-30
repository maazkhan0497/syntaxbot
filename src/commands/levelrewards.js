import { PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { deleteLevelReward, listLevelRewards, setLevelReward } from '../lib/xp.js';
import {
  INITIAL_LEVEL_ROLES, levelRewardsSeeded, renameLevelRoles, seedInitialLevelRewards,
} from '../lib/level-roles.js';

const isAdmin = (interaction) => Boolean(interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild));

function roleLine(reward, guild) {
  const role = guild?.roles?.cache?.get(reward.role_id);
  return `**Level ${reward.level}** — ${role ? role.toString() : `<@&${reward.role_id}> (role missing)`}`;
}

export const data = slash('levelrewards', 'Show and manage the roles awarded for reaching levels')
  .addSubcommand((s) => s.setName('list').setDescription('Show every configured level reward'))
  .addSubcommand((s) => s.setName('add').setDescription('Administrator: award a role at a level')
    .addIntegerOption((o) => o.setName('level').setDescription('Level required').setRequired(true).setMinValue(1).setMaxValue(10000))
    .addRoleOption((o) => o.setName('role').setDescription('Role to award').setRequired(true)))
  .addSubcommand((s) => s.setName('edit').setDescription('Administrator: change a reward’s level or role')
    .addIntegerOption((o) => o.setName('level').setDescription('Current level of the reward').setRequired(true).setMinValue(1).setMaxValue(10000))
    .addIntegerOption((o) => o.setName('new_level').setDescription('New level (leave empty to keep it)').setMinValue(1).setMaxValue(10000))
    .addRoleOption((o) => o.setName('role').setDescription('New role (leave empty to keep it)')))
  .addSubcommand((s) => s.setName('remove').setDescription('Administrator: remove the reward for a level')
    .addIntegerOption((o) => o.setName('level').setDescription('Level reward to remove').setRequired(true).setMinValue(1).setMaxValue(10000)))
  .addSubcommand((s) => s.setName('setup').setDescription('Administrator: resolve the ten initial level roles and store their IDs')
    .addBooleanOption((o) => o.setName('rename').setDescription('Also rename them to “ℇ • Name — Level N” (keeps their colours)')));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand(false) || 'list';
    const guild = interaction.guild;

    if (sub === 'list') {
      const rewards = listLevelRewards(interaction.guildId);
      const description = rewards.length
        ? rewards.map((reward) => roleLine(reward, guild)).join('\n')
        : 'No level rewards are configured yet. A server manager can add one with `/levelrewards add` or run `/levelrewards setup`.';
      await respond(interaction, {
        embeds: [embed({
          title: 'Level rewards',
          description,
          color: config.colors.brand,
          footer: levelRewardsSeeded(interaction.guildId)
            ? 'Roles are granted automatically on level-up'
            : 'Initial setup has not found every screenshot role yet — /levelrewards setup shows what is missing',
        })],
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (!isAdmin(interaction)) {
      await respond(interaction, { content: 'You need Manage Server to change level rewards.', ephemeral: true });
      return;
    }

    if (sub === 'setup') {
      const rename = interaction.options.getBoolean('rename') ?? false;
      const result = seedInitialLevelRewards(guild, { rename });
      let renameResult = { renamed: [], failed: [] };
      if (rename && result.renamed.length) renameResult = await renameLevelRoles(guild, result.renamed);

      const lines = [
        `Resolved **${result.resolved.length}/${INITIAL_LEVEL_ROLES.length}** screenshot roles.`,
        result.seeded.length ? `**Added:** ${result.seeded.map((entry) => `${entry.name} → level ${entry.level}`).join(', ')}` : '**Added:** none (all resolved levels were already configured)',
        result.renamed.length ? `**Renamed:** ${renameResult.renamed.length} role(s)${renameResult.failed.length ? ` · ${renameResult.failed.length} failed` : ''}` : null,
        result.missing.length ? `**Missing:** ${result.missing.join(', ')}` : null,
      ].filter(Boolean);
      for (const failure of renameResult.failed) lines.push(`⚠️ ${failure}`);
      lines.push('Existing roles were reused; no roles were created and stored colours were preserved.');

      await respond(interaction, {
        embeds: [embed({
          title: 'Level reward setup',
          description: lines.join('\n').slice(0, 4096),
          color: result.missing.length || renameResult.failed.length ? config.colors.warn : config.colors.success,
          footer: 'Role IDs are stored in the database — the screenshots are only the initial reference',
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === 'add') {
      const level = interaction.options.getInteger('level', true);
      const role = interaction.options.getRole('role', true);
      if (role.id === interaction.guildId || role.managed) {
        await respond(interaction, { content: 'Choose a normal server role that the bot can assign.', ephemeral: true });
        return;
      }
      const existing = listLevelRewards(interaction.guildId);
      if (existing.some((reward) => reward.level === level)) {
        await respond(interaction, { content: `Level ${level} already has a reward — use \`/levelrewards edit\` to change it.`, ephemeral: true });
        return;
      }
      if (existing.some((reward) => reward.role_id === role.id)) {
        await respond(interaction, { content: `${role} is already used by another level reward.`, ephemeral: true, allowedMentions: { parse: [] } });
        return;
      }
      setLevelReward(interaction.guildId, level, role.id);
      await respond(interaction, {
        content: `Members will receive ${role} at level ${level}.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === 'edit') {
      const level = interaction.options.getInteger('level', true);
      const newLevel = interaction.options.getInteger('new_level');
      const newRole = interaction.options.getRole('role');
      const rewards = listLevelRewards(interaction.guildId);
      const current = rewards.find((reward) => reward.level === level);
      if (!current) {
        await respond(interaction, { content: `No level reward is configured for level ${level}.`, ephemeral: true });
        return;
      }
      const targetLevel = newLevel ?? level;
      if (targetLevel !== level && rewards.some((reward) => reward.level === targetLevel)) {
        await respond(interaction, { content: `Level ${targetLevel} already has a reward. Remove it first.`, ephemeral: true });
        return;
      }
      if (newRole && (newRole.id === interaction.guildId || newRole.managed)) {
        await respond(interaction, { content: 'Choose a normal server role that the bot can assign.', ephemeral: true });
        return;
      }
      if (newRole && rewards.some((reward) => reward.role_id === newRole.id && reward.level !== level)) {
        await respond(interaction, { content: `${newRole} is already used by another level reward.`, ephemeral: true, allowedMentions: { parse: [] } });
        return;
      }
      if (targetLevel !== level) deleteLevelReward(interaction.guildId, level);
      setLevelReward(interaction.guildId, targetLevel, newRole?.id || current.role_id);
      const roleLabel = newRole ? newRole.toString() : `<@&${current.role_id}>`;
      await respond(interaction, {
        content: `Level reward updated: level ${targetLevel} → ${roleLabel}.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === 'remove') {
      const level = interaction.options.getInteger('level', true);
      const removed = deleteLevelReward(interaction.guildId, level);
      await respond(interaction, {
        content: removed ? `Removed the level ${level} reward.` : `No level reward is configured for level ${level}.`,
        ephemeral: true,
      });
    }
  });
}
