/**
 * AOTR help desk: the menu the bot posts when it is pinged, and the reference
 * embeds behind every menu option.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder } from 'discord.js';
import {
  AOTR_META, ARTIFACTS, BEGINNER_STEPS, CONTROLS, CURRENCIES, FAMILIES, GAME_INFO, GAMEPASSES,
  MAPS, MARKET_INFO, MISSION_DIFFICULTIES, MISSION_TYPES, MODIFIERS, PERKS, PRESTIGE_INFO, RAIDS,
  RAID_DIFFICULTIES, SERUMS, SERUM_RULES, TRADE_RULES, VALUE_UNITS, WAVES_INFO,
} from './aotr-data.js';
import { formatKeys, rarityIcon, topItems } from './aotr.js';
import { displayValue, findValueItem, valueToNumber } from './aotr-value-db.js';

export const AOTR_MENU_ID = 'aotr:topic';
export const AOTR_BACK_ID = 'aotr:back';
export const AOTR_COLOR = 0xb93a2f;

export function isAotrTopic(value) { return true; }

export function helpPayload() {
  return { embeds: [], components: [], allowedMentions: { parse: [] } };
}

export async function handleAotrComponent(interaction) { return false; }
