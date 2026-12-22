#!/usr/bin/env node
/**
 * Register slash commands with Discord.
 *   npm run deploy-commands                 -> global (may take up to an hour to show)
 *   DISCORD_DEV_GUILD_ID=123 npm run deploy -> instant, per-guild
 *
 * With ALLOWED_GUILD_IDS set (private mode) commands are registered as guild
 * commands inside those servers only. Global commands hold only the DM-safe
 * commands, because Discord shows global commands in a DM with the bot.
 */
import { REST, Routes } from 'discord.js';
import { config, assertConfig, isPrivateMode } from '../lib/config.js';
import { openDatabase } from '../lib/db.js';
import { applyCommandRenames } from '../lib/command-names.js';
import { allowedGuildIds } from '../lib/guild-access.js';
import { commandPayload, refreshCommandPayload, commandsForDm } from './index.js';

async function main() {
  assertConfig({ requireToken: true });
  openDatabase();
  applyCommandRenames();
  refreshCommandPayload();
  const rest = new REST({ version: '10' }).setToken(config.token);

  const targets = isPrivateMode() ? allowedGuildIds() : config.devGuildId ? [config.devGuildId] : [];

  if (!targets.length) {
    console.log(`Registering ${commandPayload.length} commands globally…`);
    const result = await rest.put(Routes.applicationCommands(config.clientId), { body: commandPayload });
    console.log(`Done. Discord now knows ${result.length} global commands.`);
    return;
  }

  if (isPrivateMode()) {
    const dmPayload = commandsForDm();
    await rest.put(Routes.applicationCommands(config.clientId), { body: dmPayload });
    console.log(`Registered ${dmPayload.length} DM commands globally (private mode).`);
  }

  for (const guildId of targets) {
    console.log(`Registering ${commandPayload.length} commands in guild ${guildId}…`);
    const result = await rest.put(Routes.applicationGuildCommands(config.clientId, guildId), {
      body: commandPayload,
    });
    console.log(`Done. Guild ${guildId} now knows ${result.length} commands.`);
  }

  if (!isPrivateMode()) {
    // Dev guild mode: the dev guild has guild commands, and DMs need the
    // global DM command list.
    const dmPayload = commandsForDm();
    await rest.put(Routes.applicationCommands(config.clientId), { body: dmPayload });
    console.log(`Registered ${dmPayload.length} DM commands globally.`);
  }
}

main().catch((error) => {
  console.error('Command registration failed:', error);
  process.exitCode = 1;
});
