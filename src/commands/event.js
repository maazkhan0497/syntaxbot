import { SlashCommandBuilder } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { cooldownGate } from './guards.js';
import { getGuildSettings, updateGuildSettings } from '../lib/store.js';
import { activeChannels } from '../lib/autogen.js';
import { c, t as translate } from '../lib/i18n.js';

export const EVENTS = [
  { name: 'member_join', label: 'a member joins' },
  { name: 'member_leave', label: 'a member leaves' },
  { name: 'boost', label: 'someone boosts the server' },
  { name: 'daily', label: 'once a day' },
];

const messages = {
  en: {
    needManage: 'You need **Manage Server** to configure events.',
    noChannels: 'Add an automatic generation channel first with `/autogen enable`, otherwise there is nowhere to post.',
    saved: 'Event triggers: **{events}**.',
    none: 'none',
  },
  ru: {
    needManage: 'Нужно право **Управлять сервером**.',
    noChannels: 'Сначала добавьте канал автогенерации через `/autogen enable`.',
    saved: 'События: **{events}**.',
    none: 'нет',
  },
};

export const data = slash('event', 'Generate content when something happens on the server')
  .addStringOption((option) =>
    option
      .setName('event')
      .setDescription('Which event')
      .setRequired(true)
      .addChoices(...EVENTS.map((event) => ({ name: event.label, value: event.name }))),
  )
  .addBooleanOption((option) => option.setName('enabled').setDescription('Enable or disable').setRequired(true));

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => translate(lang, messages, key, vars);
  await safeExecute(
    interaction,
    async () => {
      if (!canManageGuild(interaction)) {
        await respond(interaction, { content: t('needManage'), ephemeral: true });
        return;
      }
      if (!(await cooldownGate(interaction, 'event', lang))) return;

      const event = interaction.options.getString('event', true);
      const enabled = interaction.options.getBoolean('enabled', true);
      const settings = getGuildSettings(interaction.guildId);
      const current = new Set(settings.event_types || []);
      if (enabled) current.add(event);
      else current.delete(event);

      if (enabled && !activeChannels(interaction.guildId).length) {
        await respond(interaction, { content: t('noChannels'), ephemeral: true });
        return;
      }

      updateGuildSettings(interaction.guildId, {
        event_types: JSON.stringify([...current]),
        autogen_enabled: enabled ? 1 : settings.autogen_enabled,
      });

      const labels = [...current].map((name) => EVENTS.find((e) => e.name === name)?.label || name);
      await respond(interaction, {
        content: t('saved', { events: labels.length ? labels.join(', ') : t('none') }),
        ephemeral: true,
      });
    },
    lang,
  );
}
