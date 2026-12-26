/**
 * DM-based applications for The Radcat Pirates: Staff, Giveaway Claim and Crew.
 *
 * How it works:
 *   - A panel in #applications (and a crew panel in #crew-apply) olds buttons.
 *     No slash command is added, so the 100-command limit stays untouched.
 *   - A button opens a DM conversation. The bot sends each question in the DM,
 *     one at a time, and waits for the answer as a normal DM message.
 *   - When the last question is answered, the bot posts the application in the
 *      private review channel with 4 buttons: Accept, Decline, Accept with Reason
 *      and Decline with Reason.
 *   - A decision edits the review post, DMs the applicant the result and, for
 *      staff and crew applications, gives the matching role.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
 } from 'discord.js';
import { getDb } from './db.js';
import { getMeta, setMeta } from './store.js';
import { logger } from './logger.js(