import { Client, Collection, GatewayIntentBits, Partials } from 'discord.js';
import { randomUUID } from 'crypto';
import { config } from './lib/config.js';
import { createDb } from './lib/db.js';
import { initOwners } from './lib/owners.js';
import { registerCommands } from './lib/commands.js';
import { onboardingFlow } from './lib/onboarding.js';
import { handleVerificationButton } from './lib/verification.js';
import { handleHelpComponent } from './lib/help-menu.js';
import { handleRpgComponent } from './lib/rpg-ui.js';
import { handleGiveawayComponent } from './lib/giveaway.js';
import { handleRoleComponent } from './lib/roles.js';
import { handleVouchComponent } from './lib/vouches-ui.js';
import { handleAotrComponent } from './lib/aotr-help.js';
import { handleLeaderboardComponent } from './lib/leaderboard-ui.js';
import { handleSnipe } from './lib/snipe.js';
import { handleJail } from './lib/jail.js';
import { handlePrefixCommand } from './lib/prefix.js';
import { handleUwuLock } from './lib/uwu-lock.js';
import { handleLispLock } from './lib/lisp-lock.js';
import { handleShakeLock } from './lib/shake-lock.js';
import { handleMock } from './lib/mock.js';
import { handleRepCommand } from './lib/rep.js';
import { handleAuraCommand } from './lib/aura.js';
import { log } from './lib/logger.js';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.GuildMember],
});

client.commands = new Collection();
client.cooldowns = new Collection();
client.snipeCache = new Map();

let db = null;

client.once('ready', async () => {
  log.info(`Logged in as ${client.user.tag}`);
  try {
    db = createDb();
    log.info('Database ready');
  } catch (error) {
    log.error('Database init failed', error);
  }
  try {
    initOwners(client);
    log.info('Owners initialised');
  } catch (error) {
    log.error('Owners init failed', error);
  }
  try {
    await registerCommands(client);
    log.info('Commands registered');
  } catch (error) {
    log.error('Command registration failed', error);
  }
});

client.on('guildCreate', async (guild) => {
  log.info(`Joined guild ${guild.id} (${guild.name})`);
});

client.on('guildMemberAdd', async (member) => {
  try {
    await onboardingFlow(member);
  } catch (error) {
    log.error('Onboarding failed', error);
  }
  try {
    const { assignUnverifiedOnJoin } = await import('./lib/verification.js');
    await assignUnverifiedOnJoin(member);
  } catch (error) {
    log.error('Verification join handling failed', error);
  }
});

client.on('interactionCreate', async (interaction) => {
  // Component interactions first.
  if (interaction.isButton() || interaction.isStringSelectMenu()) {
    try {
      if (await handleVerificationButton(interaction)) return;
      if (await handleHelpComponent(interaction)) return;
      if (await handleRpgComponent(interaction)) return;
      if (await handleGiveawayComponent(interaction)) return;
      if (await handleRoleComponent(interaction)) return;
      if (await handleVouchComponent(interaction)) return;
      if (await handleAotrComponent(interaction)) return;
      if (await handleLeaderboardComponent(interaction)) return;
    } catch (error) {
      log.error('Component handler failed', error);
    }
  }

  if (interaction.isChatInputCommand()) {
    const command = client.commands.get(interaction.commandName);
    if (!command) return;
    try {
      await command.execute(interaction);
    } catch (error) {
      log.error(`Command ${interaction.commandName} failed`, error);
      try {
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp({ content: 'Something went wrong.', ephemeral: true });
        } else {
          await interaction.reply({ content: 'Something went wrong.', ephemeral: true });
        }
      } catch {
        /* closed */
      }
    }
    return;
  }

  // Autocomplete.
  if (interaction.isAutocomplete()) {
    const command = client.commands.get(interaction.commandName);
    if (command?.autocomplete) {
      try {
        await command.autocomplete(interaction);
      } catch (error) {
        log.error(`Autocomplete ${interaction.commandName} failed`, error);
      }
    }
  }
});

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  try {
    await handleSnipe(message);
  } catch (error) {
    log.error('Snipe handling failed', error);
  }
  try {
    await handlePrefixCommand(message);
  } catch (error) {
    log.error('Prefix handling failed', error);
  }
  try {
    await handleUwuLock(message);
  } catch (error) {
    log.error('UwU lock handling failed', error);
  }
  try {
    await handleLispLock(message);
  } catch (error) {
    log.error('Lisp lock handling failed', error);
  }
  try {
    await handleShakeLock(message);
  } catch (error) {
    log.error('Shake lock handling failed', error);
  }
  try {
    await handleMock(message);
  } catch (error) {
    log.error('Mock handling failed', error);
  }
  try {
    await handleRepCommand(message);
  } catch (error) {
    log.error('Rep command handling failed', error);
  }
  try {
    await handleAuraCommand(message);
  } catch (error) {
    log.error('Aura command handling failed', error);
  }
});

client.on('messageDelete', async (message) => {
  try {
    const { cacheSnipe } = await import('./lib/snipe.js');
    cacheSnipe(message);
  } catch (error) {
    log.error('Snipe cache failed', error);
  }
});

process.on('unhandledRejection', (reason) => {
  log.error('Unhandled rejection', reason);
});
process.on('uncaughtException', (error) => {
  log.error('Uncaught exception', error);
});

const shutdown = async () => {
  log.info('Shutting down...');
  try {
    await client.destroy();
  } catch {
    /* ignore */
  }
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

client.login(config.token).catch((error) => {
  log.error('Login failed', error);
  process.exit(1);
});
