import { version as djsVersion } from 'discord.js';
import os from 'node:os';
import { slash, respond, langOf, safeExecute, embed } from './util.js';
import { config } from '../lib/config.js';
import { globalStats } from '../lib/store.js';

export const data = slash('botinfo', 'Bot status, uptime and invite link');

function formatUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days ? `${days}d` : null, hours ? `${hours}h` : null, `${minutes}m`].filter(Boolean).join(' ');
}

export async function execute(interaction) {
  const lang = langOf(interaction);
  await safeExecute(
    interaction,
    async () => {
      const client = interaction.client;
      const stats = globalStats();
      const memory = process.memoryUsage();
      const invite = `https://discord.com/oauth2/authorize?client_id=${config.clientId}&permissions=277025508352&scope=bot%20applications.commands`;
      await respond(interaction, {
        embeds: [
          embed({
            title: 'SyntaxBot',
            description: 'A self-hosted bot that learns how your server talks and turns it into text, memes and comics.',
            color: config.colors.brand,
            thumbnail: client.user?.displayAvatarURL({ size: 256 }),
            fields: [
              { name: 'Servers', value: `${client.guilds.cache.size}`, inline: true },
              { name: 'Learned messages', value: `${stats.messages.toLocaleString('en-US')}`, inline: true },
              { name: 'Generated', value: `${stats.generated.toLocaleString('en-US')}`, inline: true },
              { name: 'Uptime', value: formatUptime(process.uptime()), inline: true },
              { name: 'Gateway ping', value: `${Math.round(client.ws.ping)} ms`, inline: true },
              { name: 'Memory', value: `${Math.round(memory.rss / 1024 / 1024)} MiB`, inline: true },
              { name: 'Runtime', value: `Node ${process.version} · discord.js ${djsVersion}`, inline: true },
              { name: 'Host', value: `${os.platform()} ${os.arch()}`, inline: true },
              { name: 'Dashboard', value: config.dashboard.enabled ? config.publicUrl : 'disabled', inline: true },
              { name: 'Invite', value: `[Add me to a server](${invite})` },
            ],
            footer: 'Original implementation — not affiliated with any other bot.',
          }),
        ],
        ephemeral: true,
      });
    },
    lang,
  );
}
