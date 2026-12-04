// Shared detectors for the quality ratchet (tests/quality-ratchet.test.mjs) and the CLI
// scripts/content-audit/cert-quality/ratchet-scan.mjs. Ported from fl.py / flags.py.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const LIMITS = { keyLongestShare: 0.3, keyShortestShare: 0.4, nearRatioHigh: 1.3, nearRatioLow: 0.75, stockQuestions: 5, repeatedQuestions: 3, minFeedbackWords: 8 };
// Absolute and hedge words that must not appear in distractors only (single words and "is not").
const CUE_WORDS = /\b(always|never|only|any|every|none|entirely|completely|impossible|guarantee[sd]?|cannot|neither|alone|mandatory|exclusively|is not|are not)\b/giu;

const norm = (text) => text.trim().toLowerCase().replace(/\s+/gu, " ").replace(/\.+$/u, "");
const terminal = (text) => (/[.?!;]$/u.test(text.trim()) ? text.trim().slice(-1) : "");
const words = (text) => text.trim().split(/\s+/u).filter(Boolean);
const cueSet = (text) => new Set([...text.matchAll(CUE_WORDS)].map((match) => match[0].toLowerCase()));

async function listJson(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listJson(full)));
    else if (entry.name.endsWith(".json")) out.push(full);
  }
  return out.sort();
}

export async function loadBank(bankId) {
  const questions = [];
  for (const file of await listJson(path.join(ROOT, "content", bankId))) {
    const data = JSON.parse(await readFile(file, "utf8"));
    if (Array.isArray(data)) questions.push(...data);
  }
  return questions;
}

export const isSingle = (question) => question.interaction?.type === "choice_single";
function split(question) {
  const options = question.interaction.options;
  const key = options.find((option) => option.optionId === question.answer.optionId);
  return { options, key, wrong: options.filter((option) => option !== key) };
}

/** Bank-wide indexes: exact repeated distractors and 5-word stock phrases. */
export function buildIndexes(questions) {
  const exact = new Map();
  const stock = new Map();
  for (const question of questions.filter(isSingle)) {
    const { wrong } = split(question);
    for (const option of wrong) {
      const exactKey = norm(option.text);
      const stockKey = words(norm(option.text)).slice(0, 5).join(" ");
      if (!exact.has(exactKey)) exact.set(exactKey, new Set());
      exact.get(exactKey).add(question.questionId);
      if (words(stockKey).length >= 5) {
        if (!stock.has(stockKey)) stock.set(stockKey, new Set());
        stock.get(stockKey).add(question.questionId);
      }
    }
  }
  return { exact, stock };
}

/** Per-question defects; the ids are shared with fl.py where a detector exists there. */
export function questionDefects(question, indexes) {
  const defects = [];
  const { options, key, wrong } = split(question);
  const keyLength = key.text.length;
  const nearest = wrong.reduce((best, option) => (Math.abs(option.text.length - keyLength) < Math.abs(best.text.length - keyLength) ? option : best));
  if (keyLength >= LIMITS.nearRatioHigh * nearest.text.length) defects.push("len_long");
  if (keyLength <= LIMITS.nearRatioLow * nearest.text.length) defects.push("len_short");
  if (wrong.some((option) => terminal(option.text) !== terminal(key.text))) defects.push("punct_mismatch");
  const keyCues = cueSet(key.text);
  if (wrong.some((option) => [...cueSet(option.text)].some((cue) => !keyCues.has(cue)))) defects.push("cue_word_only_in_distractors");
  const prefixes = wrong.map((option) => words(norm(option.text)).slice(0, 3).join(" "));
  if (new Set(prefixes).size < prefixes.length) defects.push("shared_prefix");
  if (wrong.some((option) => (indexes.exact.get(norm(option.text))?.size ?? 0) >= LIMITS.repeatedQuestions)) defects.push("repeated_distractor");
  if (wrong.some((option) => (indexes.stock.get(words(norm(option.text)).slice(0, 5).join(" "))?.size ?? 0) > LIMITS.stockQuestions)) defects.push("stock_phrase");
  if (new Set(options.map((option) => norm(option.text))).size < options.length) defects.push("duplicate_options");
  const messages = new Map((question.feedback?.messages ?? []).map((message) => [message.targetId, message.text]));
  for (const option of wrong) {
    if (words(messages.get(option.optionId) ?? "").length < LIMITS.minFeedbackWords) defects.push(`short_feedback:${option.optionId}`);
  }
  return defects;
}

/** Unit-level key length shares (unique longest / unique shortest option). */
export function keyShares(unitQuestions) {
  let longest = 0;
  let shortest = 0;
  for (const question of unitQuestions) {
    const lengths = question.interaction.options.map((option) => option.text.length);
    const keyLength = split(question).key.text.length;
    const unique = lengths.filter((length) => length === keyLength).length === 1;
    if (unique && keyLength === Math.max(...lengths)) longest += 1;
    if (unique && keyLength === Math.min(...lengths)) shortest += 1;
  }
  return { longest: longest / unitQuestions.length, shortest: shortest / unitQuestions.length };
}

