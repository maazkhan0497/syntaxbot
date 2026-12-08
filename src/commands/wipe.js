import { ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild } from './util.js';
import { wipeChannel, wipeGuild, wipeImages, wipeUser } from '../lib/store.js';
import { t as translate } from '../lib/i18n.js';
import { rebuildChannelChains } from '../lib/learning.js';
import { deleteCachedImages } from '../lib/imagecache.js';
import { markDirty } from '../lib/markov.js';
import { corpusStats } from '../lib/store.js';
import { isBotOwner } from '../lib/owners.js';

const messages = {
  en: {
    needManage: 'Only server managers can wipe stored data.',
    confirmTitle: 'Delete stored data?',
    confirmBody:
      'This permanently deletes what I learned. It cannot be undone.\n\nScope: **{scope}**{target}\nStored now: {messages} messages, {transitions} transitions, {images} images.',
    scopeGuild: 'everything on this server',
    scopeChannel: 'one channel',
    scopeUser: 'one member',
    scopeImages: 'collected images only',
    confirm: 'Delete',
    cancel: 'Cancel',
    done: 'Deleted. Stored now: {messages} messages, {transitions} transitions, {images} images.',
    cancelled: 'Nothing was deleted.',
    timeout: 'No confirmation — nothing was deleted.',
    noUser: 'Pick a member with the `user` option first.',
    noChannel: 'Pick a channel with the `channel` option first.',
    noImages: 'No stored images to delete.',
  },
  ru: {
    needManage: 'Только управляющие сервером могут удалять данные.',
    confirmTitle: 'Удалить сохранённые данные?',
    confirmBody:
      'Это навсегда удалит выученное. Отменить нельзя.\n\nОбласть: **{scope}**{target}\nСейчас: {messages} сообщений, {transitions} переходов, {images} изображений.',
    scopeGuild: 'весь сервер',
    scopeChannel: 'один канал',
    scopeUser: 'один участник',
    scopeImages: 'только изображения',
    confirm: 'Удалить',
    cancel: 'Отмена',
    done: 'Удалено. Осталось: {messages} сообщений, {transitions} переходов, {images} изображений.',
    cancelled: 'Ничего не удалено.',
    timeout: 'Подтверждения не было — ничего не удалено.',
    noUser: 'Сначала укажите участника.',
    noChannel: 'Сначала укажите канал.',
    noImages: 'Нет сохранённых изображений.',
  },
};

export const data = slash('wipe', 'Delete message data I have stored')
  .addStringOption((option) =>
    option
      .setName('scope')
      .setDescription('What to delete')
      .setRequired(true)
      .addChoices(
        { name: 'everything on this server', value: 'guild' },
        { name: 'one channel', value: 'channel' },
        { name: 'one member', value: 'user' },
        { name: 'collected images only', value: 'images' },
      ),
  )
  .addChannelOption((option) => option.setName('channel').setDescription('Channel to wipe'))
  .addUserOption((option) => option.setName('user').setDescription('Member whose messages to wipe'));

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => translate(lang, messages, key, vars);
  await safeExecute(
    interaction,
    async () => {
      // /wipe is only reachable through /owner, but a bot owner without
      // Manage Server must still be able to wipe their own servers' data.
      if (!canManageGuild(interaction) && !isBotOwner(interaction.user?.id)) {
        await respond(interaction, { content: t('needManage'), ephemeral: true });
        return;
      }

      const scope = interaction.options.getString('scope', true);
      const channel = interaction.options.getChannel('channel');
      const user = interaction.options.getUser('user');
      if (scope === 'user' && !user) {
        await respond(interaction, { content: t('noUser'), ephemeral: true });
        return;
      }
      if (scope === 'channel' && !channel) {
        await respond(interaction, { content: t('noChannel'), ephemeral: true });
        return;
      }

      const stats = corpusStats(interaction.guildId);
      const scopeLabel =
        scope === 'guild' ? t('scopeGuild') : scope === 'channel' ? t('scopeChannel') : scope === 'user' ? t('scopeUser') : t('scopeImages');
      const target =
        scope === 'channel' ? ` — <#${channel.id}>` : scope === 'user' ? ` — <@${user.id}>` : '';

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('wipe_yes').setLabel(t('confirm')).setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('wipe_no').setLabel(t('cancel')).setStyle(ButtonStyle.Secondary),
      );

      await interaction.reply({
        content: `**${t('confirmTitle')}**\n${t('confirmBody', {
          scope: scopeLabel,
          target,
          messages: stats.messages,
          transitions: stats.transitions,
          images: stats.images,
        })}`,
        components: [row],
        ephemeral: true,
      });

      const reply = await interaction.fetchReply();
      let confirmation;
      try {
        confirmation = await reply.awaitMessageComponent({
          filter: (component) => component.user.id === interaction.user.id,
          time: 60_000,
        });
      } catch {
        await interaction.editReply({ content: t('timeout'), components: [] });
        return;
      }

      if (confirmation.customId !== 'wipe_yes') {
        await confirmation.update({ content: t('cancelled'), components: [] });
        return;
      }

      if (scope === 'guild') {
        deleteCachedImages(wipeGuild(interaction.guildId));
        markDirty(interaction.guildId);
      } else if (scope === 'channel') {
        deleteCachedImages(wipeChannel(interaction.guildId, channel.id));
        markDirty(interaction.guildId, channel.id);
      } else if (scope === 'user') {
        const affected = wipeUser(interaction.guildId, user.id);
        // Replay the remaining messages so their words leave the chains too.
        await rebuildChannelChains(interaction.guildId, affected);
        markDirty(interaction.guildId);
      } else {
        const { removed, files } = wipeImages(interaction.guildId);
        deleteCachedImages(files);
        if (!removed) {
          await confirmation.update({ content: t('noImages'), components: [] });
          return;
        }
      }

      const after = corpusStats(interaction.guildId);
      await confirmation.update({
        content: t('done', { messages: after.messages, transitions: after.transitions, images: after.images }),
        components: [],
      });
    },
    lang,
  );
}
