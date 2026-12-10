// Deterministic glossary tagging (LEARN-GLOSSARY-01, G2). One mechanism produces every
// `glossaryTermIds` of a bank:
//   tag(term, question) = an alias of the term occurs in `prompt` (after removing the term's
//                         blocked phrases)
//                         AND the question lies in an allowed scope of the term (allowScopes:
//                         units where the term is background, never the subject of the question
//                         or the feature that decides the answer; a term without scopes is
//                         never assigned)
//                         AND (term, question) is not an explicit exclusion
//   then terms implied by a more specific tagged term are dropped (impliedBy).
// Allowed scopes are "node" or "node/unit" paths. Exclusions record manual leak decisions so a recompute
// never restores them. Config: config/glossary-tagging/<trackId>.json.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { findAliasOccurrence } from "./glossary-contract.mjs";

export const TAGGING_SCHEMA_VERSION = "patternly-glossary-tagging-v1";

export function taggingConfigPath(rootDirectory, trackId) {
  return path.join(rootDirectory, "config", "glossary-tagging", `${trackId}.json`);
}

export function loadTaggingConfig(rootDirectory, trackId) {
  const file = taggingConfigPath(rootDirectory, trackId);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

export function inAllowedScope(config, termId, question) {
  const scopes = config.allowScopes?.[termId] ?? [];
  return scopes.some((scope) => scope === question.nodeId || scope === `${question.nodeId}/${question.mentalUnitId}`);
}

function promptFor(config, termId, prompt) {
  let value = prompt;
  for (const phrase of config.blockedPhrases?.[termId] ?? []) value = value.split(phrase).join(" ");
  return value;
}

// A conceptual question about the term itself ("What must a feasibility predicate satisfy?",
// "What does a stable sort guarantee?"): the term is the grammatical subject right after the
// question word and an auxiliary verb. A definition would answer such a question.
function escapeForPattern(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isConceptualAboutTerm(term, prompt) {
  return term.aliases.some((alias) => new RegExp(
    `^(?:What|Which|Why|How)\\b[^?.]{0,40}?\\b(?:must|should|does|do|is|are|can|will)\\s+(?:[\\p{L}\\p{N}'-]+\\s+){0,3}?${escapeForPattern(alias)}(?![\\p{L}\\p{N}])`,
    "iu"
  ).test(prompt));
}

export function computeGlossaryTermIds(glossary, config, question) {
  const excluded = new Set((config.exclusions ?? []).filter((entry) => entry.questionId === question.questionId).map((entry) => entry.termId));
  const tagged = new Set();
  for (const term of glossary.terms) {
    if (excluded.has(term.termId) || !inAllowedScope(config, term.termId, question)) continue;
    const prompt = promptFor(config, term.termId, question.prompt);
    if (term.aliases.some((alias) => findAliasOccurrence(prompt, alias)) && !isConceptualAboutTerm(term, question.prompt)) tagged.add(term.termId);
  }
  for (const [termId, specific] of Object.entries(config.impliedBy ?? {})) {
    if (specific.some((other) => tagged.has(other))) tagged.delete(termId);
  }
  return [...tagged].sort();
}

export function questionFiles(rootDirectory, trackId) {
  const base = path.join(rootDirectory, "content", trackId);
  const out = [];
  for (const node of readdirSync(base, { withFileTypes: true })) {
    if (!node.isDirectory()) continue;
    for (const unit of readdirSync(path.join(base, node.name))) if (unit.endsWith(".json")) out.push(path.join(base, node.name, unit));
  }
  return out.sort();
}

// Rewrites glossaryTermIds in place (compact JSON, as the bank files are stored). Returns counts.
export function applyTagging({ rootDirectory, trackId, glossary, config, write = true }) {
  let before = 0, after = 0, changed = 0;
  for (const file of questionFiles(rootDirectory, trackId)) {
    const questions = JSON.parse(readFileSync(file, "utf8"));
    let dirty = false;
    for (const question of questions) {
      const current = question.glossaryTermIds ?? [];
      const next = computeGlossaryTermIds(glossary, config, question);
      if (current.length) before += 1;
      if (next.length) after += 1;
      if (JSON.stringify(current) === JSON.stringify(next)) continue;
      dirty = true; changed += 1;
      if (next.length) question.glossaryTermIds = next; else delete question.glossaryTermIds;
    }
    if (dirty && write) writeFileSync(file, JSON.stringify(questions));
  }
  return { before, after, changed };
}

if (process.argv[1] && import.meta.url === new URL(`file://${path.resolve(process.argv[1])}`).href) {
  const rootDirectory = path.resolve(new URL("../../", import.meta.url).pathname);
  const trackId = process.argv[2];
  const glossary = JSON.parse(readFileSync(path.join(rootDirectory, "content", "glossaries", `${trackId}.json`), "utf8"));
  const config = loadTaggingConfig(rootDirectory, trackId);
  console.log(JSON.stringify(applyTagging({ rootDirectory, trackId, glossary, config, write: process.argv.includes("--write") })));
}
