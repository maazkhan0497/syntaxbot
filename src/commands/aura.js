/**
 * /aura — XP levels: view a member's aura, or add/remove it (Manage Server).
 * Same XP store as the bare `aura`, `aura add` and `aura remove` triggers.
 */
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { canManageGuild } from './util.js';
import { changeXP, getXPBalance, levelForXP, xpProgress } from '../lib/xp.js';

export const data = slash('aura', 'View, add or remove member aura (XP)')
  .addSubcommand((s) => s.setName('view').setDescription('Show a member’s aura and level')
    .addUserOption((o) => o.setName('member').setDescription('Member to check (defaults to you)')))
  .addSubcommand((s) => s.setName('add').setDescription('Add aura to a member')
    .addUserOption((o) => o.setName('member').setDescription('Member to credit').setRequired(true))
    .addIntegerOption((o) => o.setName('amount').setDescription('Aura (XP) to add').setRequired(true).setMinValue(1).setMaxValue(1_000_000)))
  .addSubcommand((s) => s.setName('remove').setDescription('Remove aura from a member')
    .addUserOption((o) => o.setName('member').setDescription('Member to debit').setRequired(true))
    .addIntegerOption((o) => o.setName('amount').setDescription('Aura (XP) to remove').setRequired(true).setMinValue(1).setMaxValue(1_000_000)));

async function view(interaction) {
  const user = interaction.options.getUser('member') || interaction.user;
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    await respond(interaction, { content: 'That member is not in this server.', ephemeral: true });
    return;
  }
  const total = getXPBalance(interaction.guildId, user.id);
  const level = levelForXP(total);
  const progress = xpProgress(total);
  await respond(interaction, {
    embeds: [embed({
      title: `✨ ${user.globalName || user.username}`,
      description: [
        `**Aura:** ${total.toLocaleString('en-US')} XP`,
        `**Level:** ${level}`,
        `**Progress:** ${progress.inLevel.toLocaleString('en-US')} / ${progress.span.toLocaleString('en-US')} to level ${level + 1}`,
      ].join('\n'),
      thumbnail: user.displayAvatarURL?.({ extension: 'png', size: 256 }) || null,
    })],
    allowedMentions: { parse: [] },
  });
}

async function adjust(interaction, add) {
  if (!canManageGuild(interaction)) {
    await respond(interaction, { content: 'You need Manage Server to change aura.', ephemeral: true });
    return;
  }
  const user = interaction.options.getUser('member', true);
  const amount = interaction.options.getInteger('amount', true);
  if (user.bot) {
    await respond(interaction, { content: 'Bots do not have aura.', ephemeral: true });
    return;
  }
  const total = changeXP(interaction.guildId, user.id, add ? 'add' : 'remove', amount);
  await respond(interaction, {
    content: `${add ? '✨ Added' : '➖ Removed'} **${amount.toLocaleString('en-US')}** aura ${add ? 'for' : 'from'} <@${user.id}>. They are now level **${levelForXP(total)}** with **${total.toLocaleString('en-US')}** XP.`,
    allowedMentions: { parse: [] },
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'view') return view(interaction);
    return adjust(interaction, sub === 'add');
  });
}
