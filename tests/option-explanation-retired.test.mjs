import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

// 2026-12-08 owner decision: the per-option `explanation` field was never shown to learners and is retired.
// Wrong-option feedback lives in feedback.messages.

function* jsonFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* jsonFiles(full);
    else if (entry.name.endsWith(".json")) yield full;
  }
}

function optionsWithExplanation(node, found = []) {
  if (Array.isArray(node)) node.forEach((item) => optionsWithExplanation(item, found));
  else if (node && typeof node === "object") {
    for (const option of node.interaction?.options ?? []) if (option && Object.hasOwn(option, "explanation")) found.push(option.optionId);
    Object.values(node).forEach((value) => optionsWithExplanation(value, found));
  }
  return found;
}

test("no content file carries interaction.options[].explanation", () => {
  const offenders = [];
  for (const file of jsonFiles("content")) {
    const raw = readFileSync(file, "utf8");
    if (raw.includes('"explanation"') && optionsWithExplanation(JSON.parse(raw)).length > 0) offenders.push(file);
  }
  assert.deepEqual(offenders, [], "run node scripts/content/strip-option-explanations.mjs content");
});

