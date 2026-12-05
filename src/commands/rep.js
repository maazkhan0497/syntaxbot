/**
 * /rep — reputation scores and daily reputation points.
 * Same scoring as the bare `rep`, `rep+` and `rep-` triggers.
 */
import { slash, respond, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { DEFAULT_REP_AMOUNT, giveRep, repAllowance, repScore } from '../lib/rep-score.js';

function profile(interaction, user) {
  const score = repScore(interaction.guildId, user.id);
  const allowance = repAllowance(interaction.guildId, interaction.user.id);
  return embed({
    title: `⭐ ${user.globalName || user.username}`,
    description: [
      `**Reputation:** ${score >= 0 ? `+${score}` : score}`,
      '',
      `**Your points today:** +${allowance.positive} / -${allowance.negative}`,
      'Use `/rep add` or `/rep remove` to move a member’s score.',
    ].join('\n'),
    thumbnail: user.displayAvatarURL?.({ extension: 'png', size: 256 }) || null,
    footer: `Default amount: ${DEFAULT_REP_AMOUNT}`,
  });
}

async function view(interaction) {
  const user = interaction.options.getUser('member') || interaction.user;
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    await respond(interaction, { content: 'That member is not in this server.', ephemeral: true });
    return;
  }
  await respond(interaction, { embeds: [profile(interaction, user)], allowedMentions: { parse: [] } });
}

async function adjust(interaction, positive) {
  const user = interaction.options.getUser('member', true);
  const amount = interaction.options.getInteger('amount') || DEFAULT_REP_AMOUNT;
  if (user.bot) {
    await respond(interaction, { content: 'Bots do not have reputation.', ephemeral: true });
    return;
  }
  if (user.id === interaction.user.id) {
    await respond(interaction, { content: 'You cannot give reputation to yourself.', ephemeral: true });
    return;
  }
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) {
    await respond(interaction, { content: 'That member is not in this server.', ephemeral: true });
    return;
  }
  const allowance = repAllowance(interaction.guildId, interaction.user.id);
  const remaining = positive ? allowance.positive : allowance.negative;
  if (remaining < amount) {
    await respond(interaction, {
      content: `You only have **${remaining}** ${positive ? 'positive' : 'negative'} reputation point${remaining === 1 ? '' : 's'} left today.`,
      ephemeral: true,
    });
    return;
  }
  const result = giveRep({
    guildId: interaction.guildId,
    authorId: interaction.user.id,
    targetId: user.id,
    amount,
    positive,
  });
  await respond(interaction, {
    embeds: [embed({
      title: positive ? 'Reputation given' : 'Reputation removed',
      description: [
        `${positive ? '➕' : '➖'} **${amount}** ${positive ? 'to' : 'from'} <@${user.id}>`,
        `Their reputation is now **${result.score >= 0 ? `+${result.score}` : result.score}**.`,
        `Your points left today: +${result.remaining.positive} / -${result.remaining.negative}`,
      ].join('\n'),
      color: positive ? config.colors.success : config.colors.danger || config.colors.brand,
    })],
    allowedMentions: { parse: [] },
  });
}

export const data = slash('rep', 'Give reputation and check reputation scores')
  .addSubcommand((s) => s.setName('view').setDescription('Show reputation and your remaining daily points')
    .addUserOption((o) => o.setName('member').setDescription('Member to check (defaults to you)')))
  .addSubcommand((s) => s.setName('add').setDescription('Give positive reputation')
    .addUserOption((o) => o.setName('member').setDescription('Member to give reputation').setRequired(true))
    .addIntegerOption((o) => o.setName('amount').setDescription(`Points to give (default ${DEFAULT_REP_AMOUNT})`).setMinValue(1).setMaxValue(100)))
  .addSubcommand((s) => s.setName('remove').setDescription('Give negative reputation')
    .addUserOption((o) => o.setName('member').setDescription('Member to take reputation from').setRequired(true))
    .addIntegerOption((o) => o.setName('amount').setDescription(`Points to remove (default ${DEFAULT_REP_AMOUNT})`).setMinValue(1).setMaxValue(100)));

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    const sub = interaction.options.getSubcommand();
    if (sub === 'view') return view(interaction);
    return adjust(interaction, sub === 'add');
  });
}
