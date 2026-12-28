import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { computeGlossaryTermIds, loadTaggingConfig, questionFiles } from "../scripts/content/glossary-tagging.mjs";

const root = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
const load = (trackId) => ({
  glossary: JSON.parse(readFileSync(path.join(root, "content", "glossaries", `${trackId}.json`), "utf8")),
  config: loadTaggingConfig(root, trackId),
});

for (const trackId of readdirSync(path.join(root, "content", "glossaries")).map((name) => name.replace(/\.json$/, ""))) {
  const { glossary, config } = load(trackId);
  const termIds = new Set(glossary.terms.map((term) => term.termId));

  test(`${trackId}: tagging config references only known terms`, () => {
    assert.equal(config.schemaVersion, "patternly-glossary-tagging-v1");
    assert.equal(config.trackId, trackId);
    for (const termId of Object.keys(config.blockedPhrases ?? {})) assert.ok(termIds.has(termId), termId);
    for (const [termId, specific] of Object.entries(config.impliedBy ?? {})) for (const id of [termId, ...specific]) assert.ok(termIds.has(id), id);
  });

  test(`${trackId}: every glossaryTermIds equals the deterministic tagging result`, () => {
    const questions = questionFiles(root, trackId).flatMap((file) => JSON.parse(readFileSync(file, "utf8")));
    const drift = questions.filter((question) => JSON.stringify(question.glossaryTermIds ?? []) !== JSON.stringify(computeGlossaryTermIds(glossary, config, question))).map((question) => question.questionId);
    assert.deepEqual(drift, [], `run: node scripts/content/glossary-tagging.mjs ${trackId} --write`);
  });
}

test("every prompt occurrence is tagged, except blocked phrases and implied terms", () => {
  const { glossary, config } = load("coding-interview-dsa-problem-solving");
  const tag = (prompt) => computeGlossaryTermIds(glossary, config, { questionId: "x", prompt });
  assert.deepEqual(tag("Validate a binary search tree."), ["bst"]);
  assert.deepEqual(tag("What does binary search require?"), ["binary-search"], "a question about the term itself is tagged too");
  const both = tag("State the auxiliary space and the space complexity.");
  assert.ok(both.includes("auxiliary-space") && !both.includes("space-complexity"));
});
