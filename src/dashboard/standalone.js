#!/usr/bin/env node
/**
 * Run only the dashboard (no message learning, no automatic generation).
 * Useful when the bot runs in a separate process or container.
 */
import { Client, GatewayIntentBits } from 'discord.js';
import { config, assertConfig } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import { openDatabase } from '../lib/db.js';
import { startDashboard } from './server.js';

const log = logger.child('dashboard-standalone');

async function main() {
  assertConfig({ requireToken: true, requireOAuth: true });
  openDatabase();

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  await client.login(config.token);
  await startDashboard(client);
  log.info(`dashboard ready at ${config.publicUrl}`);
}

main().catch((error) => {
  log.error('dashboard failed to start', error);
  process.exit(1);
});
