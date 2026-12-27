import { AttachmentBuilder, EmbedBuilder } from 'discord.js';
import { slash, respond, respondError, safeExecute } from './util.js';
import { getXPBalance, getXPRank, getXPSettings, xpProgress } from '../lib/xp.js';
import { xpAccentHex } from '../lib/xp-ui.js';
import { renderRankCard, renderRankThemeCard, renderTitanGhoulsCard } from '../lib/xp-card.js';
import { BOOSTER_RANK_CARD, rankCardByKey, rankCardChoices } from '../lib/rank-cards.js';
import { isPrimaryOwner } from '../lib/owners.js';
import { ownerFlexGif } from '../lib/owner-flex.js';
import { equipRankCard, getEquippedRankCard, netWorth } from '../lib/rpg-db.js';
import { voiceMinutes } from '../lib/voice.js';
import { countVouches } from '../lib/vouches.js';
import { getMessageCounts } from '../lib/store.js';

export const data = slash('rank', 'Show your or another member’s XP rank card')
  .addUserOption((o) => o.setName('user').setDescription('Member to view (defaults to you)'))
  .addStringOption((o) =>
    o
      .setName('card')
      .setDescription('Equip one of your bought rank cards (yours only)')
      .addChoices(...rankCardChoices()),
  );

/** The one leveling view used by `/rank`. */
export async function showRank(interaction) {
  const cardChoice = interaction.options.getString('card');
  if (cardChoice) {
    const theme = rankCardByKey(cardChoice);
    if (!theme) {
      await respondError(interaction, 'That rank card does not exist.');
      return;
    }
    if (cardChoice === BOOSTER_RANK_CARD.key) {
      if (interaction.options.getUser('user')?.id && interaction.options.getUser('user').id !== interaction.user.id) {
        await respondError(interaction, 'You can equip your booster card only on your own rank card.');
        return;
      }
      if (interaction.guildId !== '1571249248761028638'
        || !interaction.member?.roles?.cache?.has('1586730398363295766')) {
        await respondError(interaction, 'Nitro Nebula is unlocked while you have the Blox Fruits Server Booster role.');
        return;
      }
    } else {
      try {
        equipRankCard(interaction.guildId, interaction.user.id, cardChoice);
      } catch (error) {
        await respondError(interaction, error.message || 'You cannot equip that card.');
        return;
      }
    }
  }

  const user = interaction.options.getUser('user') || interaction.user;
  const settings = getXPSettings(interaction.guildId);
  const totalXP = getXPBalance(interaction.guildId, user.id);
  const progress = xpProgress(totalXP);
  const totalMembers = interaction.guild?.memberCount ?? null;

  await interaction.deferReply();

  const owned = getEquippedRankCard(interaction.guildId, user.id);
  const targetMember = user.id === interaction.user.id
    ? interaction.member
    : await interaction.guild?.members?.fetch(user.id).catch(() => null);
  const activeBooster = interaction.guildId === '1571249248761028638'
    && targetMember?.roles?.cache?.has('1586730398363295766');
  const theme = cardChoice === BOOSTER_RANK_CARD.key
    ? BOOSTER_RANK_CARD
    : (owned ? rankCardByKey(owned.card_key) : (activeBooster ? BOOSTER_RANK_CARD : null));
  const worth = netWorth(interaction.guildId, user.id);
  const voice = voiceMinutes(interaction.guildId, user.id);
  const reputation = countVouches(interaction.guildId, user.id);

  // A bought card always wins: it is what the member paid for.
  if (theme) {
    const card = await renderRankThemeCard({
      theme,
      guildName: interaction.guild?.name || 'Server',
      username: user.username,
      cash: worth.balance,
      shards: worth.total,
      rank: getXPRank(interaction.guildId, user.id),
      totalMembers,
      level: progress.level,
      voiceMinutes: voice,
      reputation,
      aura: worth.level,
    });

    await respond(interaction, {
      files: [new AttachmentBuilder(card, { name: `${theme.key}.png` })],
      allowedMentions: { parse: [] },
    });
    return;
  }

  // The primary owner gets the Titan Ghouls community card. Owners added at
  // runtime with /botowner do not, so the card stays unique to the account
  // named in BOT_OWNER_IDS. The reply is public either way.
  if (isPrimaryOwner(user.id)) {
    const card = await renderTitanGhoulsCard({
      username: user.username,
      cash: worth.balance,
      netWorth: worth.total,
      rank: getXPRank(interaction.guildId, user.id),
      totalMembers,
      level: progress.level,
      messages: getMessageCounts(interaction.guildId, user.id).total,
      reputation,
      aura: worth.level,
    });

    // The flex GIF is a small thumbnail tucked into the card corner, not a
    // full-width banner below it.
    const flex = new EmbedBuilder()
      .setColor(0xffd83d)
      .setImage('attachment://titan-ghouls-card.png')
      .setThumbnail(ownerFlexGif())
      .setFooter({ text: '👑 Owner flex' });

    await respond(interaction, {
      embeds: [flex],
      files: [new AttachmentBuilder(card, { name: 'titan-ghouls-card.png' })],
      allowedMentions: { parse: [] },
    });
    return;
  }

  const card = await renderRankCard({
    username: user.username,
    avatarURL: user.displayAvatarURL({ extension: 'png', size: 256 }),
    level: progress.level,
    xp: progress.inLevel,
    xpNeeded: progress.span,
    totalXP,
    rank: getXPRank(interaction.guildId, user.id),
    totalMembers,
    cash: worth.balance,
    shards: worth.total,
    voiceMinutes: voice,
    reputation,
    aura: worth.level,
    accent: xpAccentHex(settings.icon_type),
  });

  await respond(interaction, {
    files: [new AttachmentBuilder(card, { name: 'rank.png' })],
    allowedMentions: { parse: [] },
  });
}

export async function execute(interaction) {
  await safeExecute(interaction, () => showRank(interaction));
}
