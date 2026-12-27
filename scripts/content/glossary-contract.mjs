// Bank glossary contract (LEARN-GLOSSARY-01, slice G1).
//
// One authored glossary per bank lives at content/glossaries/<trackId>.json, outside the
// question tree (content/<trackId>/<nodeId>/<mentalUnitId>.json), so it never reaches the
// question loader. Questions opt in to terms with `glossaryTermIds`.
//
// Two bank-level rules are enforced here:
//   1. every `glossaryTermIds` entry exists in the bank glossary;
//   2. one alias of each listed term occurs in the question's prompt
//      (options are deliberately not searched: the glossary must not help eliminate options).
// A definition may contain the correct answer: the learner opens it knowingly as a hint.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GLOSSARY_TERM_ID_PATTERN } from "./question-contract.mjs";

export const GLOSSARY_SCHEMA_VERSION = "patternly-glossary-v1";
export const MAX_DEFINITION_SENTENCES = 3;
const DEFAULT_ROOT_DIRECTORY = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
const TERM_KEYS = ["termId", "term", "aliases", "definition", "example", "sourceRef", "relatedTermIds"];
const REQUIRED_TERM_KEYS = ["termId", "term", "aliases", "definition", "sourceRef"];
const LIMITS = Object.freeze({ term: 120, definition: 600, example: 300, aliasMin: 2, aliasMax: 80 });

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function addError(errors, pathName, message) {
  errors.push(`${pathName}: ${message}`);
}

function exactKeys(value, allowed, required, pathName, errors) {
  if (!isRecord(value)) {
    addError(errors, pathName, "must be an object");
    return false;
  }
  for (const key of required) if (!Object.hasOwn(value, key)) addError(errors, `${pathName}.${key}`, "is required");
  for (const key of Object.keys(value)) if (!allowed.includes(key)) addError(errors, `${pathName}.${key}`, "is not allowed");
  return true;
}

function text(value, pathName, errors, maxLength) {
  if (typeof value !== "string" || value.trim().length === 0) {
    addError(errors, pathName, "must be a non-empty string");
    return false;
  }
  if (value.trim() !== value) addError(errors, pathName, "must not contain surrounding whitespace");
  if (maxLength && value.length > maxLength) addError(errors, pathName, `must be at most ${maxLength} characters`);
  return true;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Shared matching rule (also documented in glossary.schema.json; the APP underlines with the
// same rule): whole-word match; an alias with at least two uppercase letters (an acronym such
// as "SLI" or "SLIs") is case-sensitive, any other alias is case-insensitive.
export function aliasPattern(alias) {
  const caseSensitive = (alias.match(/\p{Lu}/gu) ?? []).length >= 2;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(alias)}(?![\\p{L}\\p{N}])`, caseSensitive ? "u" : "iu");
}

export function findAliasOccurrence(textValue, alias) {
  if (typeof textValue !== "string") return null;
  const match = aliasPattern(alias).exec(textValue);
  return match ? { index: match.index, length: match[0].length, text: match[0] } : null;
}

export function countSentences(value) {
  const body = value.replace(/\b(?:e\.g|i\.e|etc|vs|cf)\./giu, "x");
  return body.split(/[.!?](?:\s+|$)/u).filter((part) => part.trim().length > 0).length;
}

export function validateGlossary(glossary, { trackId } = {}) {
  const errors = [];
  if (!exactKeys(glossary, ["schemaVersion", "trackId", "terms"], ["schemaVersion", "trackId", "terms"], "glossary", errors)) return { valid: false, errors };
  if (glossary.schemaVersion !== GLOSSARY_SCHEMA_VERSION) addError(errors, "glossary.schemaVersion", `must equal ${GLOSSARY_SCHEMA_VERSION}`);
  if (trackId !== undefined && glossary.trackId !== trackId) addError(errors, "glossary.trackId", `must equal ${trackId}`);
  if (!Array.isArray(glossary.terms) || glossary.terms.length === 0) {
    addError(errors, "glossary.terms", "must be a non-empty array");
    return { valid: false, errors };
  }
  const termIds = new Set();
  const aliasOwners = new Map();
  glossary.terms.forEach((term, index) => {
    const termPath = `glossary.terms[${index}]`;
    if (!exactKeys(term, TERM_KEYS, REQUIRED_TERM_KEYS, termPath, errors)) return;
    if (typeof term.termId !== "string" || !GLOSSARY_TERM_ID_PATTERN.test(term.termId)) addError(errors, `${termPath}.termId`, "must be a lowercase kebab-case term ID");
    else if (termIds.has(term.termId)) addError(errors, `${termPath}.termId`, `duplicates ${term.termId}`);
    else termIds.add(term.termId);
    text(term.term, `${termPath}.term`, errors, LIMITS.term);
    if (text(term.definition, `${termPath}.definition`, errors, LIMITS.definition) && countSentences(term.definition) > MAX_DEFINITION_SENTENCES) {
      addError(errors, `${termPath}.definition`, `must have at most ${MAX_DEFINITION_SENTENCES} sentences`);
    }
    if (Object.hasOwn(term, "example") && text(term.example, `${termPath}.example`, errors, LIMITS.example) && countSentences(term.example) > 1) {
      addError(errors, `${termPath}.example`, "must be one sentence");
    }
    if (typeof term.sourceRef !== "string" || !/^https:\/\/\S+$/u.test(term.sourceRef)) addError(errors, `${termPath}.sourceRef`, "must be an https URL");
    if (!Array.isArray(term.aliases) || term.aliases.length === 0) addError(errors, `${termPath}.aliases`, "must be a non-empty array");
    else term.aliases.forEach((alias, aliasIndex) => {
      const aliasPath = `${termPath}.aliases[${aliasIndex}]`;
      if (!text(alias, aliasPath, errors, LIMITS.aliasMax)) return;
      if (alias.length < LIMITS.aliasMin) addError(errors, aliasPath, `must be at least ${LIMITS.aliasMin} characters`);
      // Aliases are compared case-insensitively across the whole bank so one word never
      // opens two different definitions.
      const key = alias.toLocaleLowerCase("en");
      const owner = aliasOwners.get(key);
      if (owner !== undefined && owner !== term.termId) addError(errors, aliasPath, `"${alias}" is already an alias of ${owner}`);
      else if (owner === term.termId) addError(errors, aliasPath, `duplicates alias "${alias}"`);
      else aliasOwners.set(key, term.termId);
    });
  });
  glossary.terms.forEach((term, index) => {
    if (!isRecord(term) || !Object.hasOwn(term, "relatedTermIds")) return;
    const relatedPath = `glossary.terms[${index}].relatedTermIds`;
    if (!Array.isArray(term.relatedTermIds) || term.relatedTermIds.length === 0) {
      addError(errors, relatedPath, "must be a non-empty array");
      return;
    }
    if (new Set(term.relatedTermIds).size !== term.relatedTermIds.length) addError(errors, relatedPath, "must not contain duplicates");
    for (const relatedId of term.relatedTermIds) {
      if (relatedId === term.termId) addError(errors, relatedPath, "must not reference the term itself");
      else if (!termIds.has(relatedId)) addError(errors, relatedPath, `references unknown term ${relatedId}`);
    }
  });
  return { valid: errors.length === 0, errors };
}

// Bank-level usage check. `glossary` is null when the bank has no glossary file.
export function validateGlossaryUsage(glossary, questions) {
  const errors = [];
  const terms = new Map((glossary?.terms ?? []).map((term) => [term.termId, term]));
  for (const question of questions) {
    if (!Object.hasOwn(question, "glossaryTermIds")) continue;
    const label = `question ${question.questionId}.glossaryTermIds`;
    if (!glossary) {
      addError(errors, label, "requires a bank glossary at content/glossaries/<trackId>.json");
      continue;
    }
    const searchable = [question.prompt];
    for (const termId of question.glossaryTermIds) {
      const term = terms.get(termId);
      if (!term) {
        addError(errors, label, `references unknown term ${termId}`);
        continue;
      }
      const occurs = term.aliases.some((alias) => searchable.some((value) => findAliasOccurrence(value, alias)));
      if (!occurs) addError(errors, label, `no alias of ${termId} occurs in prompt`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function glossaryPath(rootDirectory, trackId) {
  return path.join(rootDirectory, "content", "glossaries", `${trackId}.json`);
}

function readOptionalJson(filePath) {
  return existsSync(filePath) ? JSON.parse(readFileSync(filePath, "utf8")) : null;
}

export function loadBankGlossary({ rootDirectory = DEFAULT_ROOT_DIRECTORY, trackId } = {}) {
  return {
    glossary: readOptionalJson(glossaryPath(rootDirectory, trackId))
  };
}

// Full bank check used by the builder: file shapes plus usage against the bank's questions.
export function validateBankGlossary({ glossary, questions, trackId }) {
  const errors = [];
  if (glossary) errors.push(...validateGlossary(glossary, { trackId }).errors);
  if (errors.length === 0) errors.push(...validateGlossaryUsage(glossary, questions).errors);
  return { valid: errors.length === 0, errors };
}
