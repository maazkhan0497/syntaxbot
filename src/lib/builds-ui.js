/**
 * `/builds` — interactive AOTR build browser.
 *
 * Builds are grouped by family. Every component id carries the member who
 * opened it and the issue time, so another member cannot drive the menu and a
 * stale menu can answer "expired" rather than edit an unrelated message.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
} from 'discord.js';
import {
  BUILD_FAMILIES,
  buildById,
  buildsOfFamily,
  display,
  familyByKey,
} from './builds-data.js';

export const BUILD_MENU_TTL_MS = 15 * 60 * 1000;
const ID_PREFIX = 'bld';
const COLOR = 0xb93a2f;

function clip(text, limit = 1024) {
  const value = String(text ?? '');
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}…`;
}

function encode(parts) {
  return [ID_PREFIX, ...parts].join(':');
}

function parse(customId) {
  const parts = String(customId || '').split(':');
  if (parts[0] !== ID_PREFIX) return null;
  const userId = parts[2];
  const issuedAt = Number(parts[3]);
  if (!userId || !Number.isFinite(issuedAt)) return null;
  return {
    action: parts[1],
    userId,
    issuedAt,
    familyKey: parts[4] || null,
  };
}

function expired(issuedAt, now = Date.now()) {
  return !Number.isFinite(issuedAt) || now - issuedAt > BUILD_MENU_TTL_MS;
}

/* ------------------------------------------------------------------ embeds */

export function buildsMainEmbed() {
  const lines = [
    'Verified AOTR builds, kept separate and shown exactly as supplied.',
    '',
    ...BUILD_FAMILIES.map(
      (family) =>
        `⚔️ **${family.name}** — ${family.builds.length} build${family.builds.length === 1 ? '' : 's'}`,
    ),
    '',
    '-# Choose a family below, then pick a build. Unsupplied stats are marked “Not provided”.',
  ];
  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('🛡️ AOTR Build Database')
    .setDescription(lines.join('\n'))
    .setFooter({ text: `${BUILD_FAMILIES.length} families · verified entry data only` });
}

export function familyEmbed(familyKey) {
  const family = familyByKey(familyKey);
  if (!family) return null;
  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`⚔️ ${family.name} builds`)
    .setDescription(
      [
        `**Family:** ${family.name}`,
        `**Family effects:** ${display(null)}`,
        '',
        ...family.builds.map(
          (entry) =>
            `**Build ${entry.number} — ${entry.name}**\n` +
            `> Weapon: ${display(entry.weapon)} · Purpose: ${display(entry.purpose)}`,
        ),
        '',
        '-# Pick a build below to open its full card.',
      ].join('\n'),
    )
    .setFooter({ text: 'Each build is stored as its own entry · no values are combined or estimated' });
}

function listLines(entries, empty = 'Not provided') {
  if (!entries?.length) return empty;
  return entries.map((entry, index) => `${index + 1}. **${entry.name}**`).join('\n');
}

export function buildEmbed(buildId) {
  const entry = buildById(buildId);
  if (!entry) return null;
  const skills = entry.skills.length
    ? entry.skills
        .map((item, index) => `${index + 1}. **${item.name}** — Effect: ${display(item.effect)}`)
        .join('\n')
    : display(null);
  const perks = entry.perks.length
    ? entry.perks
        .map(
          (item, index) =>
            `${index + 1}. **${item.name}** — Lv10: ${display(item.level10)} · ${display(item.explanation)}`,
        )
        .join('\n')
    : display(null);
  const scrolls = entry.scrolls.length
    ? entry.scrolls.map((item, index) => `${index + 1}. **${item.name}** — ${display(item.buffs)}`).join('\n')
    : display(null);
  const artifacts = entry.artifacts.length
    ? entry.artifacts
        .map(
          (item, index) =>
            `${index + 1}. **${item.name}** — ${display(item.stat)} · Roll: ${display(item.roll)}`,
        )
        .join('\n')
    : display(null);

  const damage = entry.damage;
  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`Build ${entry.number} · ${clip(entry.name, 200)}`)
    .setDescription(
      `**${entry.family} / ${entry.weapon} / ${entry.purpose}**\n` +
        '-# Full build card. Fields that were not supplied are explicitly marked.',
    )
    .addFields(
      {
        name: '🏷️ BUILD INFORMATION',
        value: [
          `**Build number:** ${display(entry.number)}`,
          `**Family:** ${display(entry.family)}`,
          `**Weapon:** ${display(entry.weapon)}`,
          `**Intended use:** ${display(entry.purpose)}`,
        ].join('\n'),
      },
      {
        name: '🧬 FAMILY EFFECTS',
        value: display(entry.familyEffects),
      },
      {
        name: '💉 SERUM AND SKILLS',
        value: clip(
          [
            `**Serum:** ${display(entry.serum.name)}`,
            `**Serum skills:** ${display(entry.serum.skills)}`,
            `**Serum effects:** ${display(entry.serum.effects)}`,
            '',
            '**Selected skills**',
            skills,
          ].join('\n'),
        ),
      },
      {
        name: '🎯 PERKS',
        value: clip(perks),
      },
      {
        name: '📜 MEMORY SCROLLS',
        value: clip(scrolls),
      },
      {
        name: '🗡️ ARTIFACTS',
        value: clip(artifacts),
      },
      {
        name: '🌿 SKILL TREE',
        value: [
          `**Support:** ${display(entry.skillTree.support)}`,
          `**Offense:** ${display(entry.skillTree.offense)}`,
          `**Defense:** ${display(entry.skillTree.defense)}`,
        ].join('\n'),
      },
      {
        name: '📊 DAMAGE REPORT',
        value: [
          `**Normal:** ${display(damage.normal)}`,
          `**Critical:** ${display(damage.critical)}`,
          `**Super-critical:** ${display(damage.superCritical)}`,
          `**Burst:** ${display(damage.burst)}`,
          `**Sustained:** ${display(damage.sustained)}`,
          `**Other:** ${display(damage.other)}`,
        ].join('\n'),
      },
    )
    .setFooter({
      text: `Build ${entry.number} · ${entry.family} · damage values not supplied are not invented`,
    });
}

/* -------------------------------------------------------------- components */

function mainRow(userId, issuedAt) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(encode(['family', userId, issuedAt]))
      .setPlaceholder('Choose a build family…')
      .addOptions(
        BUILD_FAMILIES.map((family) => ({
          label: family.name,
          description: `${family.builds.length} builds`,
          value: family.key,
          emoji: '⚔️',
        })),
      ),
  );
}

function familyRow(userId, issuedAt, familyKey) {
  const family = familyByKey(familyKey);
  const builds = buildsOfFamily(familyKey);
  const select = new StringSelectMenuBuilder()
    .setCustomId(encode(['build', userId, issuedAt, familyKey]))
    .setPlaceholder('Choose a build…')
    .addOptions(
      builds.map((entry) => ({
        label: `Build ${entry.number} — ${entry.name}`.slice(0, 100),
        description: `${entry.weapon} · ${entry.purpose}`.slice(0, 100),
        value: entry.id,
      })),
    );
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode(['home', userId, issuedAt]))
      .setLabel('🏠 Main Menu')
      .setStyle(ButtonStyle.Primary),
  );
  return [new ActionRowBuilder().addComponents(select), buttons];
}

function buildRow(userId, issuedAt, familyKey) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encode(['back', userId, issuedAt, familyKey]))
      .setLabel('◀ Back to builds')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(encode(['home', userId, issuedAt]))
      .setLabel('🏠 Main Menu')
      .setStyle(ButtonStyle.Primary),
  );
}

export function buildBrowserPayload(interaction) {
  const userId = interaction.user?.id || '0';
  const issuedAt = Date.now();
  return {
    embeds: [buildsMainEmbed()],
    components: [mainRow(userId, issuedAt)],
    allowedMentions: { parse: [] },
  };
}

/* -------------------------------------------------------------- interaction */

async function replyEphemeral(interaction, content) {
  try {
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    } else {
      await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  } catch {
    /* already closed */
  }
}

async function update(interaction, payload) {
  try {
    await interaction.update(payload);
  } catch (error) {
    if ([10062, 40060, 10008].includes(error?.code)) {
      await replyEphemeral(interaction, 'That build browser is no longer active. Run `/builds` for a fresh one.');
      return;
    }
    throw error;
  }
}

/** Handle all `bld:*` components; false means the interaction is not ours. */
export async function handleBuildComponent(interaction) {
  if (!interaction?.isButton?.() && !interaction?.isStringSelectMenu?.()) return false;
  const parsed = parse(interaction.customId);
  if (!parsed) return false;

  if (parsed.userId !== interaction.user?.id) {
    await replyEphemeral(interaction, `This build browser belongs to <@${parsed.userId}>. Run \`/builds\` to open your own.`);
    return true;
  }
  if (expired(parsed.issuedAt)) {
    await replyEphemeral(interaction, 'This build browser expired. Run `/builds` for a fresh one.');
    return true;
  }

  try {
    if (parsed.action === 'family' && interaction.isStringSelectMenu()) {
      const familyKey = interaction.values?.[0];
      const embed = familyEmbed(familyKey);
      if (!embed) {
        await replyEphemeral(interaction, 'That build family is not available.');
        return true;
      }
      await update(interaction, { embeds: [embed], components: familyRow(parsed.userId, parsed.issuedAt, familyKey) });
      return true;
    }

    if (parsed.action === 'build' && interaction.isStringSelectMenu()) {
      const entry = buildById(interaction.values?.[0]);
      const embed = entry ? buildEmbed(entry.id) : null;
      if (!embed) {
        await replyEphemeral(interaction, 'That build is not in the database.');
        return true;
      }
      await update(interaction, {
        embeds: [embed],
        components: [buildRow(parsed.userId, parsed.issuedAt, parsed.familyKey)],
      });
      return true;
    }

    if (interaction.isButton()) {
      if (parsed.action === 'home') {
        await update(interaction, { embeds: [buildsMainEmbed()], components: [mainRow(parsed.userId, parsed.issuedAt)] });
        return true;
      }
      if (parsed.action === 'back') {
        const embed = familyEmbed(parsed.familyKey);
        if (!embed) {
          await replyEphemeral(interaction, 'That build family is no longer available.');
          return true;
        }
        await update(interaction, {
          embeds: [embed],
          components: familyRow(parsed.userId, parsed.issuedAt, parsed.familyKey),
        });
        return true;
      }
    }
  } catch {
    await replyEphemeral(interaction, 'Could not open that build view. Run `/builds` to start again.');
    return true;
  }

  await replyEphemeral(interaction, 'That control is not valid here. Run `/builds` to start again.');
  return true;
}
