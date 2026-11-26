import { AttachmentBuilder } from 'discord.js';
import { generateText as markovGenerate, buildChainFromTexts, markovTokenCount } from './markov.js';
import {
  bumpStat,
  countMarkovRows,
  effectiveChannelConfig,
  getGuildSettings,
  getUserMessages,
  isPremiumGuild,
  listLearnedChannels,
} from './store.js';
import { isTypeAllowed, limitsFor, premiumTypes } from './premium.js';
import { plainText, sanitizeOutput, truncate } from './filters.js';
import { avatarUrl, loadImageOrNull, pickStoredImage, randomMemberAvatar } from './media.js';
import { renderBruh, renderComic, renderDemotivator, renderEmojiImage, renderImpact, renderQuote, renderRage, renderLobster, FACE_KINDS } from '../render/memes.js';
import { logger } from '../lib/logger.js';

const log = logger.child('generator');

export const GENERATION_TYPES = ['text', 'bruh', 'impact', 'demotivator', 'rage', 'comics', 'jacque', 'lobster', 'dialog', 'emoji'];

export const TYPE_LABELS = {
  text: 'plain text',
  bruh: 'bruh reaction',
  impact: 'impact meme',
  demotivator: 'demotivational poster',
  rage: 'rage comic',
  comics: 'comic strip',
  jacque: 'quote card',
  lobster: 'decorative text',
  dialog: 'fake dialog',
  emoji: 'emoji tiles',
};

/**
 * Generate a sentence for a guild. Tries the requested channel first, then
 * falls back to the most active learned channel in the server.
 */
export function generateSentence({ guildId, channelId, minWords = 5, maxWords = 28, seed = null, premium = false }) {
  const candidates = [];
  if (channelId && countMarkovRows(guildId, channelId) > 0) candidates.push(channelId);
  for (const row of listLearnedChannels(guildId)) {
    if (!candidates.includes(row.channel_id)) candidates.push(row.channel_id);
  }

  for (const sourceChannelId of candidates.slice(0, 5)) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const text = markovGenerate({
        guildId,
        channelId: sourceChannelId,
        maxWords: premium ? maxWords : Math.min(maxWords, 24),
        minWords,
        seed: seed && attempt === 0 ? seed : undefined,
      });
      if (text && text.split(/\s+/).length >= Math.min(minWords, 3)) {
        return { text, sourceChannelId };
      }
    }
  }
  return { text: '', sourceChannelId: null };
}

/** Build a fake conversation from two members' own message histories. */
export function generateDialog({ guild, guildId, channelId, participants, lines = 6, lang }) {
  const members = participants?.length ? participants : [...guild.members.cache.values()].filter((m) => !m.user.bot);
  if (members.length < 2) {
    // Fall back to anonymous voices if the member cache is empty.
    const anonymous = [{ displayName: 'someone', id: null }, { displayName: 'someone else', id: null }];
    return buildDialogFromPeople({ guildId, channelId, people: anonymous, lines, anonymous: true });
  }
  const shuffled = [...members].sort(() => Math.random() - 0.5).slice(0, 2);
  return buildDialogFromPeople({
    guildId,
    channelId,
    people: shuffled.map((m) => ({ id: m.id, displayName: m.displayName || m.user.username })),
    lines,
  });
}

function buildDialogFromPeople({ guildId, channelId, people, lines, anonymous = false }) {
  const corpora = people.map((person) => {
    if (person.id) {
      const rows = getUserMessages(guildId, person.id, 400);
      if (rows.length >= 5) return buildChainFromTexts(rows.map((r) => r.content));
    }
    return null;
  });

  const fallbackCorpus = () => {
    const generated = generateSentence({ guildId, channelId, minWords: 4, maxWords: 14 });
    return generated.text;
  };

  const output = [];
  for (let i = 0; i < lines; i += 1) {
    const person = people[i % people.length];
    let line = '';
    const chain = corpora[i % corpora.length];
    if (chain && chain.map2.size) {
      line = markovGenerate({ chain, maxWords: 14, minWords: 3 });
    }
    if (!line) line = fallbackCorpus();
    if (!line) line = '…';
    output.push(`**${person.displayName}:** ${sanitizeOutput(truncate(plainText(line), 180), { allowMentions: false, allowLinks: false })}`);
  }
  return output.join('\n');
}

export function allowedTypes(premium) {
  return premiumTypes(premium);
}

export function chooseType(guildId, channelId, premium) {
  const { types } = effectiveChannelConfig(guildId, channelId);
  const usable = types.filter((type) => isTypeAllowed(type, premium));
  const list = usable.length ? usable : ['text'];
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Produce one piece of generated content, ready to send.
 * @returns {Promise<{text: string, files: AttachmentBuilder[], type: string}>}
 */
export async function buildGeneratedContent({ guild, channelId, type = 'text', lang = 'en', premiumOverride = null }) {
  const guildId = guild.id;
  const premium = premiumOverride ?? isPremiumGuild(guildId);
  const settings = getGuildSettings(guildId);
  const resolvedType = isTypeAllowed(type, premium) ? type : 'text';
  const limits = limitsFor(premium);
  const out = { text: '', files: [], type: resolvedType };

  const sentence = (min = 5, max = 26) => {
    const result = generateSentence({ guildId, channelId, minWords: min, maxWords: max, premium });
    return result.text;
  };

  const sanitize = (value) =>
    sanitizeOutput(value, {
      allowMentions: Boolean(settings.mentions_enabled),
      allowLinks: Boolean(settings.links_enabled),
    });

  const memberList = [...guild.members.cache.values()].filter((m) => !m.user.bot);
  const randomMember = () => (memberList.length ? memberList[Math.floor(Math.random() * memberList.length)] : null);
  const randomName = () => randomMember()?.displayName || randomMember()?.user?.username || 'someone';

  if (resolvedType === 'text') {
    const text = sentence(6, 30);
    if (!text) return out;
    out.text = sanitize(text);
  } else if (resolvedType === 'dialog') {
    const text = generateDialog({ guild, guildId, channelId, lines: premium ? 8 : 6, lang });
    if (!text) return out;
    out.text = sanitize(text);
  } else if (resolvedType === 'bruh') {
    const caption = sentence(2, 8) || 'bruh';
    const member = randomMember();
    const avatar = member ? await loadImageOrNull(avatarUrl(member.user, 512)) : null;
    const image = avatar || (await pickStoredImage(guildId, channelId))?.image || null;
    const buffer = await renderBruh({ image, caption: plainText(caption), author: member?.displayName || '' });
    out.files.push(new AttachmentBuilder(buffer, { name: 'bruh.png' }));
    out.text = sanitize(caption);
  } else if (resolvedType === 'impact') {
    const top = sentence(2, 8);
    const bottom = sentence(2, 10);
    const stored = await pickStoredImage(guildId, channelId);
    const buffer = await renderImpact({ image: stored?.image || null, top: plainText(top), bottom: plainText(bottom), seed: guildId });
    out.files.push(new AttachmentBuilder(buffer, { name: 'impact.png' }));
  } else if (resolvedType === 'demotivator') {
    const title = sentence(3, 10);
    const subtitle = sentence(4, 16);
    const stored = await pickStoredImage(guildId, channelId);
    const buffer = await renderDemotivator({
      image: stored?.image || null,
      title: plainText(title).toUpperCase().slice(0, 60),
      subtitle: plainText(subtitle).slice(0, 120),
      seed: guildId,
    });
    out.files.push(new AttachmentBuilder(buffer, { name: 'demotivator.png' }));
  } else if (resolvedType === 'rage') {
    const panels = [];
    for (let i = 0; i < 4; i += 1) {
      panels.push({ text: sentence(2, 7), face: FACE_KINDS[i % FACE_KINDS.length] });
    }
    const buffer = await renderRage({ panels });
    out.files.push(new AttachmentBuilder(buffer, { name: 'rage.png' }));
  } else if (resolvedType === 'comics') {
    const panels = [];
    for (let i = 0; i < (premium ? 4 : 3); i += 1) {
      const member = randomMember();
      panels.push({
        text: sentence(4, 16) || '…',
        author: member?.displayName || 'anon',
        avatar: member ? await loadImageOrNull(avatarUrl(member.user, 256)) : null,
      });
    }
    const buffer = await renderComic({ panels });
    out.files.push(new AttachmentBuilder(buffer, { name: 'comic.png' }));
  } else if (resolvedType === 'jacque') {
    const quote = sentence(5, 20);
    if (!quote) return out;
    const stored = await pickStoredImage(guildId, channelId);
    const buffer = await renderQuote({ image: stored?.image || null, quote: plainText(quote), author: randomName() });
    out.files.push(new AttachmentBuilder(buffer, { name: 'quote.png' }));
  } else if (resolvedType === 'lobster') {
    const text = sentence(2, 6);
    if (!text) return out;
    const stored = await pickStoredImage(guildId, channelId);
    const buffer = await renderLobster({ image: stored?.image || null, text: plainText(text) });
    out.files.push(new AttachmentBuilder(buffer, { name: 'lobster.png' }));
  } else if (resolvedType === 'emoji') {
    if (!limits.emojiImages) return out;
    const text = sentence(1, 4).replace(/[^\p{L}\p{N} ]/gu, '') || 'hello';
    const buffer = await renderEmojiImage({ text: text.slice(0, 40) });
    out.files.push(new AttachmentBuilder(buffer, { name: 'emoji.png' }));
    out.text = sanitize(text);
  }

  if (out.text || out.files.length) bumpStat(guildId, 'generated');
  return out;
}

/** Describe what a server has learned; used by /information and the dashboard. */
export function describeCorpus(guildId, channelId = null) {
  const channels = listLearnedChannels(guildId);
  const selected = channelId ? channels.find((c) => c.channel_id === channelId) : null;
  return {
    channels: channels.length,
    transitions: channelId ? markovTokenCount(guildId, channelId) : channels.reduce((sum, c) => sum + Number(c.weight || 0), 0),
    selectedWeight: selected ? Number(selected.weight) : 0,
  };
}
