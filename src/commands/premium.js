import { SlashCommandSubcommandBuilder } from 'discord.js';
import { slash, respond, langOf, safeExecute, canManageGuild, embed, timeLeft } from './util.js';
import { getGuildSettings, isPremiumGuild, listPremiumKeys, redeemPremiumKey } from '../lib/store.js';
import { PREMIUM_LIMITS } from '../lib/premium.js';
import { config } from '../lib/config.js';
import { c, t as translate } from '../lib/i18n.js';

const messages = {
  en: {
    title: 'SyntaxBot Premium',
    active: 'Premium is active on this server until **{until}** ({left} left).',
    inactive: 'This server is on the **free** plan.',
    features: 'What Premium adds',
    redeemUsage: 'Use `/premium redeem key:<your key>` to activate.',
    needManage: 'You need **Manage Server** to activate Premium.',
    redeemed: 'Premium activated for **{days}** days. Active until **{until}**.',
    invalid: 'That key does not exist.',
    alreadyUsed: 'That key has already been redeemed.',
    whereToGet: 'Keys are issued by the bot operator. Hosting the bot yourself? Run `npm run premium-key` to mint keys for your own community.',
    noKeys: 'No keys have been created on this instance yet.',
  },
  ru: {
    title: 'SyntaxBot Premium',
    active: 'Premium активен до **{until}** (осталось {left}).',
    inactive: 'Сервер на **бесплатном** плане.',
    features: 'Что даёт Premium',
    redeemUsage: 'Активируйте: `/premium redeem key:<ключ>`.',
    needManage: 'Нужно право **Управлять сервером**.',
    redeemed: 'Premium активирован на **{days}** дней. До **{until}**.',
    invalid: 'Такого ключа нет.',
    alreadyUsed: 'Ключ уже использован.',
    whereToGet: 'Ключи выдаёт владелец бота. Если вы хостите сами — `npm run premium-key`.',
    noKeys: 'На этом инстансе ключи ещё не создавались.',
  },
};

const redeem = new SlashCommandSubcommandBuilder()
  .setName('redeem')
  .setDescription('Activate Premium with a key')
  .addStringOption((option) => option.setName('key').setDescription('Premium key').setRequired(true).setMaxLength(80));

export const data = slash('premium', 'Show Premium features and activate a key').addSubcommand(redeem);

export async function execute(interaction) {
  const lang = langOf(interaction);
  const t = (key, vars) => translate(lang, messages, key, vars);
  await safeExecute(
    interaction,
    async () => {
      if (interaction.options.getSubcommand(false) === 'redeem') {
        if (!canManageGuild(interaction)) {
          await respond(interaction, { content: t('needManage'), ephemeral: true });
          return;
        }
        const key = interaction.options.getString('key', true).trim();
        const result = redeemPremiumKey(key, interaction.guildId, interaction.user.id);
        if (!result.ok) {
          await respond(interaction, { content: result.reason === 'redeemed' ? t('alreadyUsed') : t('invalid'), ephemeral: true });
          return;
        }
        await respond(interaction, {
          content: t('redeemed', {
            days: result.days,
            until: `<t:${result.until}:D>`,
          }),
          ephemeral: true,
        });
        return;
      }

      const premium = isPremiumGuild(interaction.guildId);
      const settings = getGuildSettings(interaction.guildId);
      const free = PREMIUM_LIMITS.free;
      const pro = PREMIUM_LIMITS.premium;
      const rows = [
        ['Generation cooldown', `${free.cooldownSeconds}s`, `${pro.cooldownSeconds}s`],
        ['Automatic channels', `${free.maxAutogenChannels}`, `${pro.maxAutogenChannels}`],
        ['Minimum timer', `${free.minIntervalMinutes} min`, `${pro.minIntervalMinutes} min`],
        ['Messages between posts', `${free.minAutogenEvery}`, `${pro.minAutogenEvery}`],
        ['Word filters', `${free.maxFilters}`, `${pro.maxFilters}`],
        ['Generation types', `${free.autogenTypes.length}`, `${pro.autogenTypes.length}`],
        ['Emoji tile images', 'no', 'yes'],
      ];
      const fields = [
        {
          name: 'Feature · free · premium',
          value: rows.map(([name, f, p]) => `**${name}** — ${f} → ${p}`).join('\n'),
        },
        {
          name: t('features'),
          value: [
            '• shorter cooldowns for every command',
            '• more automatic generation channels and custom intervals',
            '• extra generation types: quote cards, decorative text, fake dialogs, emoji tiles',
            '• up to 200 custom word filters',
            '• advanced per-channel settings',
          ].join('\n'),
        },
      ];
      if (listPremiumKeys(1).length === 0 && !premium) fields.push({ name: 'Keys', value: t('noKeys') });

      await respond(interaction, {
        embeds: [
          embed({
            title: t('title'),
            description: premium
              ? t('active', { until: `<t:${settings.premium_until}:D>`, left: timeLeft(settings.premium_until) })
              : `${t('inactive')}\n\n${t('redeemUsage')}`,
            color: premium ? config.colors.success : config.colors.brand,
            fields,
            footer: t('whereToGet'),
          }),
        ],
        ephemeral: true,
      });
    },
    lang,
  );
}
