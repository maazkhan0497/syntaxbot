import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import {
  SETUP_FAILED_MESSAGE, STAFF_ROLE_SPECS, MEMBER_RUSH_STAFF_ROLE_SPECS, TEMPLATE_AOTR, TEMPLATE_MEMBER_RUSH,
  TEMPLATE_LABELS, getStaffRoleSpecs, applyStaffRolePlan, permissionNames, planStaffRoles, planSummary,
  setupEmbedFields,
} from '../lib/staff-roles.js';
import {
  getStaffDesign, staffDesignTemplates, designRoleSpecs, planDesignRoles,
} from '../lib/staff-role-designs.js';

const log = logger.child('staffroles');

const PREFIX = 'setupstaffroles:';

const STAFF_DESIGN_TEMPLATES = staffDesignTemplates();

export const data = slash('setupstaffroles', 'Create, colour and arrange the full staff role hierarchy')
  .addStringOption((o) => o
    .setName('template')
    .setDescription('Server template to set up')
    .setRequired(false)
    .addChoices(
      { name: '⚔️ AOTR Type 1', value: TEMPLATE_AOTR },
      { name: '🌊 Member Rush 1', value: TEMPLATE_MEMBER_RUSH },
    ))
  .addStringOption((o) => o
    .setName('design')
    .setDescription('One of the ten saved staff-role designs')
    .setRequired(false)
    .addChoices(...STAFF_DESIGN_TEMPLATES.map(({ label, template }) => ({ name: label.slice(0, 100), value: template }))));

function templateLabel(template) {
  const design = STAFF_DESIGN_TEMPLATES.find((choice) => choice.template === template);
  return design ? design.label : TEMPLATE_LABELS[template] || template;
}

/** Role specs for either a hand-written template or one of the designs. */
function specsForTemplate(template) {
  return getStaffDesign(template) ? designRoleSpecs(template) : getStaffRoleSpecs(template);
}

/** Accepts 'aotr', 'member_rush' or 'roles:<design>'; anything else is AOTR. */
function resolveTemplate(value) {
  if (value === TEMPLATE_MEMBER_RUSH) return TEMPLATE_MEMBER_RUSH;
  if (getStaffDesign(value)) return value;
  return TEMPLATE_AOTR;
}

function previewEmbed(plan, template) {
  const specs = specsForTemplate(template);
  const creating = plan.actions.filter((action) => !action.role).length;
  const fields = plan.ok
    ? [
        { name: 'Template', value: templateLabel(template), inline: true },
        { name: 'Roles', value: `${specs.length} rungs · ${creating} to create · ${specs.length - creating} to update`, inline: true },
        { name: 'Preview', value: plan.actions.map(planSummary).join('\n').slice(0, 1024) },
      ]
    : [{ name: '❌ Cannot run yet', value: plan.error.slice(0, 1024) }];
  return embed({
    title: plan.ok ? '⚙️ Staff role setup' : '⚠️ Staff role setup blocked',
    description: plan.ok
      ? `Template: **${templateLabel(template)}**\n\nThis creates or updates every staff role below, applies its colour and permissions, then arranges the ladder under the bot’s highest role.`
      : 'Nothing has been changed.',
    fields,
    color: plan.ok ? config.colors.brand : config.colors.danger,
    footer: plan.ok ? 'Existing roles with the same name are updated, never duplicated.' : 'Fix the role order and run the command again.',
  });
}

function confirmRow(userId, template = TEMPLATE_AOTR) {
  // Design ids contain ':' (roles:<key>), so encode them into the custom id.
  const encoded = encodeURIComponent(template);
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}confirm:${userId}:${encoded}`)
      .setLabel('Confirm setup')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${PREFIX}cancel:${userId}:${encoded}`)
      .setLabel('Cancel')
      .setEmoji('✖️')
      .setStyle(ButtonStyle.Secondary),
  );
}

async function buildPlan(guild, member = null, template = TEMPLATE_AOTR) {
  await guild.roles.fetch?.().catch(() => {});
  const cache = guild.roles.cache;
  const roles = cache && typeof cache.values === 'function' ? [...cache.values()] : [];
  const me = member || guild.members.me || (await guild.members.fetchMe().catch(() => null));
  const botHighestPosition = me?.roles?.highest?.position ?? 0;
  const plan = getStaffDesign(template)
    ? planDesignRoles({ roles, botHighestPosition, template })
    : planStaffRoles({ roles, botHighestPosition, template });
  return { me, plan };
}

function successEmbed(results, template = TEMPLATE_AOTR) {
  const { created, updated, failed, list } = setupEmbedFields(results);
  const specs = specsForTemplate(template);
  return new EmbedBuilder()
    .setColor(failed ? config.colors.warn : config.colors.success)
    .setTitle('✅ Staff Roles Successfully Configured!')
    .setDescription(
      [
        `📂 Template: **${templateLabel(template)}**`,
        `👑 **${specs.length}** roles processed`,
        '',
        '🎨 Role colours applied',
        '🔐 Permissions configured',
        '📊 Hierarchy arranged',
        '🛡️ Existing roles checked',
        '',
        '━━━━━━━━━━━━━━━━━━━━',
        '',
        '⭐ **Your server staff system is ready!**',
      ].join('\n'),
    )
    .addFields(
      { name: 'Result', value: `✅ ${created} created · ♻️ ${updated} updated${failed ? ` · ⚠️ ${failed} failed` : ''}`, inline: false },
      { name: 'Roles', value: list.slice(0, 1024), inline: false },
    )
    .setTimestamp();
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need Manage Server or Administrator to set up staff roles.', ephemeral: true });
      return;
    }
    if (!interaction.guild) return;

    const templateOption = interaction.options?.getString?.('template');
    const designOption = interaction.options?.getString?.('design');
    const template = resolveTemplate(designOption || templateOption);

    const { me, plan } = await buildPlan(interaction.guild, null, template);
    if (!me.permissions.has(PermissionsBitField.Flags.ManageRoles) && plan.ok) {
      await respond(interaction, {
        embeds: [embed({
          title: '❌ Setup Failed!',
          description: 'I need the **Manage Roles** permission before I can create or edit staff roles. Grant it in Server Settings → Roles, then run this again.',
          color: config.colors.danger,
        })],
        ephemeral: true,
      });
      return;
    }

    await respond(interaction, {
      embeds: [previewEmbed(plan, template)],
      components: plan.ok ? [confirmRow(interaction.user.id, template)] : [],
      ephemeral: true,
    });
  });
}

/** Handles the Confirm / Cancel buttons on the preview. */
export async function handleSetupStaffRolesComponent(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith(PREFIX)) return false;

  const [action, userId, templatePart] = interaction.customId.slice(PREFIX.length).split(':');
  const template = resolveTemplate(decodeURIComponent(templatePart || ''));
  if (userId !== interaction.user.id) {
    await interaction.reply({ content: 'Run `/setupstaffroles` yourself if you want to change the roles.', ephemeral: true }).catch(() => {});
    return true;
  }

  if (action === 'cancel') {
    await interaction.update({
      embeds: [embed({
        title: '✖️ Staff role setup cancelled',
        description: 'Nothing was changed. Run `/setupstaffroles` whenever you are ready.',
        color: config.colors.muted,
      })],
      components: [],
    }).catch(() => {});
    return true;
  }
  if (action !== 'confirm') return false;

  try {
    await interaction.deferUpdate();
  } catch (error) {
    log.warn('could not acknowledge the staff setup button', error);
    return true;
  }

  try {
    const { me, plan } = await buildPlan(interaction.guild, null, template);
    if (!plan.ok) {
      await interaction.editReply({
        embeds: [embed({
          title: '❌ Setup Failed!',
          description: plan.error || SETUP_FAILED_MESSAGE,
          color: config.colors.danger,
          footer: 'Nothing was changed.',
        })],
        components: [],
      });
      return;
    }
    if (!me.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
      await interaction.editReply({
        embeds: [embed({
          title: '❌ Setup Failed!',
          description: 'I need the **Manage Roles** permission to change staff roles.',
          color: config.colors.danger,
        })],
        components: [],
      });
      return;
    }

    const progress = new EmbedBuilder()
      .setColor(config.colors.brand)
      .setTitle('⚙️ Setting up staff roles…')
      .setDescription(`Template: **${templateLabel(template)}**\nStarting…`)
      .setTimestamp();

    const results = await applyStaffRolePlan(interaction.guild, plan, {
      onProgress: ({ done, total, result, results: sofar }) => {
        const { created, updated, failed } = setupEmbedFields(sofar);
        progress.setDescription(
          [
            `\`${'█'.repeat(Math.round((done / total) * 10))}${'░'.repeat(10 - Math.round((done / total) * 10))}\` **${done}/${total}**`,
            '',
            `${result.status === 'created' ? '✅' : result.status === 'updated' ? '♻️' : '⚠️'} **${result.spec.name}**`,
            '',
            `✅ ${created} created · ♻️ ${updated} updated${failed ? ` · ⚠️ ${failed} failed` : ''}`,
          ].join('\n'),
        );
        interaction.editReply({ embeds: [progress] }).catch(() => {});
      },
    });

    const { failed } = setupEmbedFields(results);
    if (failed) progress.setFooter({ text: 'Some roles could not be changed — see the list above.' });
    await interaction.editReply({ embeds: [successEmbed(results, template)], components: [] });
  } catch (error) {
    log.error('staff role setup failed', error);
    await interaction.editReply({
      content: `❌ Setup Failed! ${error.message || 'Discord rejected the request.'}`,
      embeds: [],
      components: [],
    }).catch(() => {});
  }
  return true;
}

/** Exported for the setup checks. */
export const __testing = { previewEmbed, confirmRow, successEmbed, PREFIX, templateLabel };
export { STAFF_ROLE_SPECS, MEMBER_RUSH_STAFF_ROLE_SPECS, permissionNames };
