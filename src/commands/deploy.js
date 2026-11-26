#!/usr/bin/env node
/**
 * Register slash commands with Discord.
 *   npm run deploy-commands                 -> global (may take up to an hour to show)
 *   DISCORD_DEV_GUILD_ID=123 npm run deploy -> instant, per-guild
 */
import { REST, Routes } from 'discord.js';
import { config, assertConfig } from '../lib/config.js';
import { commandPayload } from './index.js';

async function main() {
  assertConfig({ requireToken: true });
  const rest = new REST({ version: '10' }).setToken(config.token);

  const route = config.devGuildId
    ? Routes.applicationGuildCommands(config.clientId, config.devGuildId)
    : Routes.applicationCommands(config.clientId);

  console.log(`Registering ${commandPayload.length} commands ${config.devGuildId ? `in guild ${config.devGuildId}` : 'globally'}…`);
  const result = await rest.put(route, { body: commandPayload });
  console.log(`Done. Discord now knows ${result.length} commands.`);
}

main().catch((error) => {
  console.error('Command registration failed:', error);
  process.exitCode = 1;
});
