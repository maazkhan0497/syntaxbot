import {
  ActionRowBuilder, ChannelType, MessageFlags, ModalBuilder, SlashCommandSubcommandBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { slash, respond, safeExecute, embed, canManageGuild } from './util.js';
import { config } from '../lib/config.js';
import {
  boostMessageColor, getBoostMessageSettings, renderBoostEmbed, updateBoostMessageSettings,
} from '../lib/boost-message.js';

const setup = new SlashCommandSubcommandBuilder()
  .setName('setup')
  .setDescription('Choose where boost announcements are posted and how they look')
  .addChannelOption((o) => o.setName('channel').setDescription('Channel for boost announcements').setRequired(true).addChannelTypes(ChannelType.GuildText))
  .addStringOption((o) => o.setName('title').setDescription('Embed title').setMaxLength(256))
  .addStringOption((o) => o.setName('description').setDescription('Embed text — {user}, {name}, {server} and {count} are replaced').setMaxLength(4000))
  .addStringOption((o) => o.setName('color').setDescription('Embed colour as a hex code, e.g. #ff73fa').setMinLength(6).setMaxLength(7))
  .addStringOption((o) => o.setName('thumbnail').setDescription('Thumbnail image URL (defaults to the booster’s avatar)'));

const edit = new SlashCommandSubcommandBuilder()
  .setName('edit')
  .setDescription('Edit the boost message title and text in a popup');

const preview = new SlashCommandSubcommandBuilder()
  .setName('preview')
  .setDescription('Show the boost message without posting it');

const disable = new SlashCommandSubcommandBuilder()
  .setName('disable')
  .setDescription('Stop posting boost announcements');

export const data = slash('boostmessage', 'Set up and edit the message posted when someone boosts')
  .addSubcommand(setup)
  .addSubcommand(edit)
  .addSubcommand(preview)
  .addSubcommand(disable);

function summary(settings) {
  return [
    `Channel: ${settings.channel_id ? `<#${settings.channel_id}>` : 'not set'}`,
    `Status: ${settings.enabled ? 'posting on every new boost' : 'disabled'}`,
    `Title: ${settings.title}`,
    `Colour: ${settings.color}`,
    `Thumbnail: ${settings.thumbnail || 'the booster’s avatar'}`,
  ].join('\n');
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!canManageGuild(interaction)) {
      await respond(interaction, { content: 'You need **Manage Server** to change the boost message.', ephemeral: true });
      return;
    }
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'preview') {
      const settings = getBoostMessageSettings(interaction.guildId);
      await respond(interaction, {
        embeds: [renderBoostEmbed(settings, interaction.member)],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (subcommand === 'disable') {
      const settings = updateBoostMessageSettings(interaction.guildId, { enabled: 0 });
      await respond(interaction, {
        embeds: [embed({
          title: 'Boost announcements disabled',
          description: summary(settings),
          color: config.colors.muted,
          footer: 'Run /boostmessage setup again to resume',
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (subcommand === 'edit') {
      const current = getBoostMessageSettings(interaction.guildId);
      const modal = new ModalBuilder()
        .setCustomId('boostmessage:edit')
        .setTitle('Boost message');
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('title')
            .setLabel('Title')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(256)
            .setRequired(true)
            .setValue(String(current.title).slice(0, 256)),
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('description')
            .setLabel('Message ({user}, {name}, {server}, {count})')
            .setStyle(TextInputStyle.Paragraph)
            .setMaxLength(4000)
            .setRequired(true)
            .setValue(String(current.description).slice(0, 4000)),
        ),
      );
      await interaction.showModal(modal);
      const submitted = await interaction.awaitModalSubmit({
        time: 300_000,
        filter: (modalInteraction) => modalInteraction.customId === 'boostmessage:edit'
          && modalInteraction.user.id === interaction.user.id,
      }).catch(() => null);
      if (!submitted) return;
      await submitted.deferReply({ flags: MessageFlags.Ephemeral });
      const settings = updateBoostMessageSettings(interaction.guildId, {
        title: submitted.fields.getTextInputValue('title').trim(),
        description: submitted.fields.getTextInputValue('description'),
      });
      await respond(submitted, {
        embeds: [embed({
          title: 'Boost message saved',
          description: `${summary(settings)}\n\nPreviews use your account for {user} and {name}.`,
          color: boostMessageColor(settings.color),
        })],
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }

    // setup
    const channel = interaction.options.getChannel('channel', true);
    const title = interaction.options.getString('title');
    const description = interaction.options.getString('description');
    const color = interaction.options.getString('color');
    const thumbnail = interaction.options.getString('thumbnail');

    const me = interaction.guild.members.me;
    if (!channel.permissionsFor(me)?.has(['ViewChannel', 'SendMessages', 'EmbedLinks'])) {
      await respond(interaction, { content: 'I need permission to view, send messages, and embed links in that channel.', ephemeral: true });
      return;
    }

    const patch = { enabled: 1, channel_id: channel.id };
    if (title !== null) patch.title = title.trim();
    if (description !== null) patch.description = description;
    if (thumbnail !== null) {
      if (!/^https?:\/\//i.test(thumbnail.trim())) {
        await respond(interaction, { content: 'The thumbnail must be an `https://` image link, or leave it empty for the booster’s avatar.', ephemeral: true });
        return;
      }
      patch.thumbnail = thumbnail.trim();
    }
    if (color) {
      if (!/^#?[0-9a-f]{6}$/i.test(color)) {
        await respond(interaction, { content: 'Colour must be a hex code such as `#ff73fa`.', ephemeral: true });
        return;
      }
      patch.color = color.startsWith('#') ? color.toLowerCase() : `#${color.toLowerCase()}`;
    }

    const settings = updateBoostMessageSettings(interaction.guildId, patch);
    await respond(interaction, {
      embeds: [embed({
        title: 'Boost message set up',
        description: `${summary(settings)}\n\nPlaceholders: \`{user}\`, \`{name}\`, \`{server}\`, \`{count}\`. Edit the wording any time with \`/boostmessage edit\`.`,
        color: boostMessageColor(settings.color),
      })],
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
  });
}
