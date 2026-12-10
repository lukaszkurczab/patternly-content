import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { computeGlossaryTermIds, inTopicScope, loadTaggingConfig, questionFiles } from "../scripts/content/glossary-tagging.mjs";

const root = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
const trackId = "coding-interview-dsa-problem-solving";
const glossary = JSON.parse(readFileSync(path.join(root, "content", "glossaries", `${trackId}.json`), "utf8"));
const config = loadTaggingConfig(root, trackId);
const questions = questionFiles(root, trackId).flatMap((file) => JSON.parse(readFileSync(file, "utf8")));
const termIds = new Set(glossary.terms.map((term) => term.termId));
const questionIds = new Set(questions.map((question) => question.questionId));

test("tagging config references only known terms, nodes, units and questions", () => {
  assert.equal(config.schemaVersion, "patternly-glossary-tagging-v1");
  assert.equal(config.trackId, trackId);
  const scopes = new Set(questions.flatMap((question) => [question.nodeId, `${question.nodeId}/${question.mentalUnitId}`]));
  for (const [termId, list] of Object.entries(config.topicScopes)) {
    assert.ok(termIds.has(termId), `topic scope for unknown term ${termId}`);
    for (const scope of list) assert.ok(scopes.has(scope), `unknown scope ${scope} for ${termId}`);
  }
  for (const termId of Object.keys(config.blockedPhrases ?? {})) assert.ok(termIds.has(termId), termId);
  for (const [termId, specific] of Object.entries(config.impliedBy ?? {})) for (const id of [termId, ...specific]) assert.ok(termIds.has(id), id);
  const seen = new Set();
  for (const { termId, questionId, reason } of config.exclusions) {
    assert.ok(termIds.has(termId) && questionIds.has(questionId), `${termId}/${questionId}`);
    assert.ok(reason);
    assert.ok(!seen.has(`${termId}/${questionId}`), `duplicate exclusion ${termId}/${questionId}`);
    seen.add(`${termId}/${questionId}`);
  }
});

test("every glossaryTermIds in the DSA bank equals the deterministic tagging result", () => {
  const drift = questions.filter((question) => JSON.stringify(question.glossaryTermIds ?? []) !== JSON.stringify(computeGlossaryTermIds(glossary, config, question))).map((question) => question.questionId);
  assert.deepEqual(drift, [], "run: node scripts/content/glossary-tagging.mjs coding-interview-dsa-problem-solving --write");
});

test("no term is tagged in its own topic scope or on an explicit exclusion", () => {
  const excluded = new Set(config.exclusions.map((entry) => `${entry.termId}/${entry.questionId}`));
  for (const question of questions) for (const termId of question.glossaryTermIds ?? []) {
    assert.ok(!inTopicScope(config, termId, question), `${termId} tagged in its topic scope: ${question.questionId}`);
    assert.ok(!excluded.has(`${termId}/${question.questionId}`), `${termId} excluded on ${question.questionId}`);
  }
});

test("blocked phrases and implied terms are honoured", () => {
  const base = { questionId: "x", nodeId: "none", mentalUnitId: "none" };
  assert.deepEqual(computeGlossaryTermIds(glossary, config, { ...base, prompt: "Validate a binary search tree." }), ["bst"]);
  assert.deepEqual(computeGlossaryTermIds(glossary, config, { ...base, prompt: "Use binary search here." }), ["binary-search"]);
  const both = computeGlossaryTermIds(glossary, config, { ...base, prompt: "State the auxiliary space and the space complexity." });
  assert.ok(both.includes("auxiliary-space") && !both.includes("space-complexity"));
});
