// Bank glossary contract (LEARN-GLOSSARY-01, slice G1).
//
// One authored glossary per bank lives at content/glossaries/<trackId>.json, outside the
// question tree (content/<trackId>/<nodeId>/<mentalUnitId>.json), so it never reaches the
// question loader. Questions opt in to terms with `glossaryTermIds`.
//
// Three bank-level rules are enforced here:
//   1. every `glossaryTermIds` entry exists in the bank glossary;
//   2. one alias of each listed term occurs in the question's prompt or constraints
//      (options are deliberately not searched: the glossary must not help eliminate options);
//   3. a definition explains the concept and must not decide a question: neither the
//      definition nor the example may contain the text of a correct answer of any question
//      that lists the term. A hit is a defect until a human records it in
//      config/glossary-reviews/<trackId>.json as not deciding the question.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GLOSSARY_TERM_ID_PATTERN } from "./question-contract.mjs";

export const GLOSSARY_SCHEMA_VERSION = "patternly-glossary-v1";
export const GLOSSARY_REVIEWS_SCHEMA_VERSION = "patternly-glossary-reviews-v1";
export const MAX_DEFINITION_SENTENCES = 3;
const DEFAULT_ROOT_DIRECTORY = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
const TERM_KEYS = ["termId", "term", "aliases", "definition", "example", "sourceRef", "relatedTermIds"];
const REQUIRED_TERM_KEYS = ["termId", "term", "aliases", "definition", "sourceRef"];
const LIMITS = Object.freeze({ term: 120, definition: 600, example: 300, aliasMin: 2, aliasMax: 80 });
const MIN_OVERLAP_LENGTH = 3;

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

export function normalizeForOverlap(value) {
  return value.normalize("NFKC").toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// Texts that are correct answers: selected options of choice questions and accepted values of
// complexity / decision-matrix dimensions. Ordering answers are an order, not a text.
export function correctAnswerTexts(question) {
  const type = question?.interaction?.type;
  if (type === "choice_single" || type === "choice_multiple") {
    const ids = new Set(type === "choice_single" ? [question.answer?.optionId] : question.answer?.optionIds ?? []);
    return (question.interaction.options ?? []).filter((option) => ids.has(option.optionId)).map((option) => option.text);
  }
  if (type === "complexity" || type === "decision_matrix") {
    return (question.interaction.dimensions ?? []).flatMap((dimension) => {
      const accepted = new Set(dimension.acceptedValueIds ?? []);
      return (dimension.values ?? []).filter((value) => accepted.has(value.valueId)).map((value) => value.text);
    });
  }
  return [];
}

export function findAnswerOverlaps(glossary, questions) {
  const terms = new Map((glossary?.terms ?? []).map((term) => [term.termId, term]));
  const overlaps = [];
  for (const question of questions) {
    for (const termId of question.glossaryTermIds ?? []) {
      const term = terms.get(termId);
      if (!term) continue;
      for (const field of ["definition", "example"]) {
        if (typeof term[field] !== "string") continue;
        const haystack = ` ${normalizeForOverlap(term[field])} `;
        for (const answerText of correctAnswerTexts(question)) {
          const needle = normalizeForOverlap(answerText);
          if (needle.length >= MIN_OVERLAP_LENGTH && haystack.includes(` ${needle} `)) {
            overlaps.push({ termId, questionId: question.questionId, field, answerText });
          }
        }
      }
    }
  }
  return overlaps;
}

export function validateGlossaryReviews(reviews, { trackId } = {}) {
  const errors = [];
  if (!exactKeys(reviews, ["schemaVersion", "trackId", "answerOverlapReviews"], ["schemaVersion", "trackId", "answerOverlapReviews"], "glossaryReviews", errors)) return { valid: false, errors };
  if (reviews.schemaVersion !== GLOSSARY_REVIEWS_SCHEMA_VERSION) addError(errors, "glossaryReviews.schemaVersion", `must equal ${GLOSSARY_REVIEWS_SCHEMA_VERSION}`);
  if (trackId !== undefined && reviews.trackId !== trackId) addError(errors, "glossaryReviews.trackId", `must equal ${trackId}`);
  if (!Array.isArray(reviews.answerOverlapReviews)) addError(errors, "glossaryReviews.answerOverlapReviews", "must be an array");
  else {
    const seen = new Set();
    reviews.answerOverlapReviews.forEach((review, index) => {
      const reviewPath = `glossaryReviews.answerOverlapReviews[${index}]`;
      if (!exactKeys(review, ["termId", "questionId", "note"], ["termId", "questionId", "note"], reviewPath, errors)) return;
      text(review.termId, `${reviewPath}.termId`, errors);
      text(review.questionId, `${reviewPath}.questionId`, errors);
      text(review.note, `${reviewPath}.note`, errors);
      const key = `${review.termId}\u0000${review.questionId}`;
      if (seen.has(key)) addError(errors, reviewPath, "duplicates another review");
      seen.add(key);
    });
  }
  return { valid: errors.length === 0, errors };
}

// Bank-level usage check. `glossary` is null when the bank has no glossary file.
export function validateGlossaryUsage(glossary, questions, { reviews = null } = {}) {
  const errors = [];
  const terms = new Map((glossary?.terms ?? []).map((term) => [term.termId, term]));
  for (const question of questions) {
    if (!Object.hasOwn(question, "glossaryTermIds")) continue;
    const label = `question ${question.questionId}.glossaryTermIds`;
    if (!glossary) {
      addError(errors, label, "requires a bank glossary at content/glossaries/<trackId>.json");
      continue;
    }
    const searchable = [question.prompt, ...(question.constraints ?? [])];
    for (const termId of question.glossaryTermIds) {
      const term = terms.get(termId);
      if (!term) {
        addError(errors, label, `references unknown term ${termId}`);
        continue;
      }
      const occurs = term.aliases.some((alias) => searchable.some((value) => findAliasOccurrence(value, alias)));
      if (!occurs) addError(errors, label, `no alias of ${termId} occurs in prompt or constraints`);
    }
  }
  const reviewed = new Set((reviews?.answerOverlapReviews ?? []).map((review) => `${review.termId}\u0000${review.questionId}`));
  const overlaps = findAnswerOverlaps(glossary, questions);
  const live = new Set();
  for (const overlap of overlaps) {
    const key = `${overlap.termId}\u0000${overlap.questionId}`;
    live.add(key);
    if (!reviewed.has(key)) {
      addError(errors, `glossary term ${overlap.termId}.${overlap.field}`, `contains the correct answer of ${overlap.questionId} ("${overlap.answerText}"); fix the definition or record a review`);
    }
  }
  for (const review of reviews?.answerOverlapReviews ?? []) {
    if (!live.has(`${review.termId}\u0000${review.questionId}`)) {
      addError(errors, `glossary review ${review.termId}/${review.questionId}`, "is stale: the overlap no longer exists");
    }
  }
  return { valid: errors.length === 0, errors, overlaps };
}

export function glossaryPath(rootDirectory, trackId) {
  return path.join(rootDirectory, "content", "glossaries", `${trackId}.json`);
}

export function glossaryReviewsPath(rootDirectory, trackId) {
  return path.join(rootDirectory, "config", "glossary-reviews", `${trackId}.json`);
}

function readOptionalJson(filePath) {
  return existsSync(filePath) ? JSON.parse(readFileSync(filePath, "utf8")) : null;
}

export function loadBankGlossary({ rootDirectory = DEFAULT_ROOT_DIRECTORY, trackId } = {}) {
  return {
    glossary: readOptionalJson(glossaryPath(rootDirectory, trackId)),
    reviews: readOptionalJson(glossaryReviewsPath(rootDirectory, trackId))
  };
}

// Full bank check used by the builder: file shapes plus usage against the bank's questions.
export function validateBankGlossary({ glossary, reviews, questions, trackId }) {
  const errors = [];
  if (glossary) errors.push(...validateGlossary(glossary, { trackId }).errors);
  if (reviews) {
    if (!glossary) errors.push("glossaryReviews: exists without a bank glossary");
    errors.push(...validateGlossaryReviews(reviews, { trackId }).errors);
  }
  if (errors.length === 0) errors.push(...validateGlossaryUsage(glossary, questions, { reviews }).errors);
  return { valid: errors.length === 0, errors };
}
