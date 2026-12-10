import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import {
  DIFFICULTY_ALIASES,
  DIFFICULTY_LABELS,
  DIFFICULTY_RANK_NAMES,
  difficultyRankOf,
  isKnownDifficultyLabel
} from "../scripts/content/difficulty-vocabulary.mjs";
import { loadCanonicalFixture, validateQuestion } from "../scripts/content/question-contract.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function* questionsIn(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* questionsIn(entryPath);
    else if (entry.name.endsWith(".json")) yield* collect(JSON.parse(readFileSync(entryPath, "utf8")));
  }
}

function* collect(value) {
  if (Array.isArray(value)) {
    for (const item of value) yield* collect(item);
  } else if (value && typeof value === "object") {
    if (typeof value.questionId === "string" && "difficulty" in value) yield value;
    for (const child of Object.values(value)) yield* collect(child);
  }
}

test("vocabulary has four canonical ranks and every alias maps into them", () => {
  assert.deepEqual(DIFFICULTY_RANK_NAMES, ["introductory", "foundational", "intermediate", "advanced"]);
  for (const [label, rank] of Object.entries(DIFFICULTY_ALIASES)) {
    assert.ok(Number.isInteger(rank) && rank >= 0 && rank <= 3, `${label} -> ${rank}`);
  }
  for (const name of DIFFICULTY_RANK_NAMES) assert.ok(name in DIFFICULTY_ALIASES, `canonical name ${name} must be an alias`);
});

test("vocabulary covers every difficulty label used by the committed banks", () => {
  const used = new Set();
  for (const question of questionsIn(path.join(repoRoot, "content"))) used.add(question.difficulty);
  assert.ok(used.size > 5);
  const unknown = [...used].filter((label) => !isKnownDifficultyLabel(label));
  assert.deepEqual(unknown, []);
  assert.ok(used.has(null), "certification banks keep difficulty null");
});

test("question contract rejects an unknown or misspelled difficulty and accepts null and aliases", () => {
  const { fixture } = loadCanonicalFixture();
  const base = structuredClone(fixture.questions[0]);
  for (const label of [null, ...DIFFICULTY_LABELS]) {
    assert.deepEqual(validateQuestion({ ...structuredClone(base), difficulty: label }).errors, [], `label ${label}`);
  }
  for (const label of ["foundatonal", "Easy", "expert", ""]) {
    const { valid, errors } = validateQuestion({ ...structuredClone(base), difficulty: label });
    assert.ok(!valid && errors.length > 0, `label ${JSON.stringify(label)} must be rejected`);
  }
  assert.equal(difficultyRankOf("foundatonal"), undefined);
});

test("alias ranks match the app selector difficultyRank", async (t) => {
  const appRoot = path.resolve(process.env.PATTERNLY_FRONTEND_ROOT ?? path.join(repoRoot, "..", "patternly"));
  const selectorPath = path.join(appRoot, "src", "application", "canonical", "practiceQuestionSelector.ts");
  if (!existsSync(selectorPath)) return t.skip("app selector not available");
  const { difficultyRank } = await import(pathToFileURL(selectorPath).href);
  const mismatches = [];
  for (const [label, rank] of Object.entries(DIFFICULTY_ALIASES)) {
    if (difficultyRank(label) !== rank) mismatches.push(`${label}: vocabulary ${rank}, app ${difficultyRank(label)}`);
  }
  assert.equal(difficultyRank(null), difficultyRankOf(null));
  assert.deepEqual(mismatches, []);
});
