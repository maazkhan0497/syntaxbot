import { EmbedBuilder, PermissionsBitField } from 'discord.js';
import { slash, respond, safeExecute } from './util.js';

export const data = slash('embed', 'Create and post a custom embed')
  .addStringOption((o) => o.setName('title').setDescription('Embed title (up to 256 characters)').setMaxLength(256))
  .addStringOption((o) => o.setName('description').setDescription('Embed text (up to 4000 characters)').setMaxLength(4000))
  .addStringOption((o) => o.setName('color').setDescription('Hex color, for example #5865F2').setMaxLength(7))
  .addStringOption((o) => o.setName('footer').setDescription('Footer text').setMaxLength(2048))
  .addStringOption((o) => o.setName('image').setDescription('HTTPS image URL').setMaxLength(500))
  .addStringOption((o) => o.setName('thumbnail').setDescription('HTTPS thumbnail URL').setMaxLength(500));

function validHttpsUrl(value) {
  if (!value) return true;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

export async function execute(interaction) {
  await safeExecute(interaction, async () => {
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageMessages) && !interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
      await respond(interaction, { content: 'You need Manage Messages or Manage Server permission to post an embed.', ephemeral: true }); return;
    }
    const title = interaction.options.getString('title');
    const description = interaction.options.getString('description');
    const color = interaction.options.getString('color') || '#5865F2';
    const footer = interaction.options.getString('footer');
    const image = interaction.options.getString('image');
    const thumbnail = interaction.options.getString('thumbnail');
    if (!title && !description) { await respond(interaction, { content: 'Provide a title or description.', ephemeral: true }); return; }
    if (!/^#?[0-9a-f]{6}$/i.test(color) || !validHttpsUrl(image) || !validHttpsUrl(thumbnail)) {
      await respond(interaction, { content: 'Use a six-digit hex color and valid HTTPS image URLs.', ephemeral: true }); return;
    }
    const hex = color.replace(/^#/, '');
    const builder = new EmbedBuilder().setColor(Number.parseInt(hex, 16));
    if (title) builder.setTitle(title);
    if (description) builder.setDescription(description);
    if (footer) builder.setFooter({ text: footer });
    if (image) builder.setImage(image);
    if (thumbnail) builder.setThumbnail(thumbnail);
    await interaction.channel.send({ embeds: [builder], allowedMentions: { parse: [] } });
    await respond(interaction, { content: 'Embed posted.', ephemeral: true });
  });
}
