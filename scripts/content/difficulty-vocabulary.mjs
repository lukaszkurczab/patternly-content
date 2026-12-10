import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const VOCABULARY_PATH = fileURLToPath(new URL("../../schemas/vocabulary/difficulty-vocabulary.json", import.meta.url));
const vocabulary = JSON.parse(readFileSync(VOCABULARY_PATH, "utf8"));

export const DIFFICULTY_RANK_NAMES = Object.freeze(vocabulary.ranks.map((entry) => entry.name));
export const DIFFICULTY_ALIASES = Object.freeze({ ...vocabulary.aliases });
export const DIFFICULTY_LABELS = Object.freeze(Object.keys(DIFFICULTY_ALIASES));
export const NULL_DIFFICULTY_RANK = vocabulary.nullRank;

/** Returns the canonical 0-3 rank for a label (null -> the neutral rank), or undefined for an unknown label. */
export function difficultyRankOf(label) {
  if (label === null) return NULL_DIFFICULTY_RANK;
  return Object.prototype.hasOwnProperty.call(DIFFICULTY_ALIASES, label) ? DIFFICULTY_ALIASES[label] : undefined;
}

export function isKnownDifficultyLabel(label) {
  return label === null || Object.prototype.hasOwnProperty.call(DIFFICULTY_ALIASES, label);
}
