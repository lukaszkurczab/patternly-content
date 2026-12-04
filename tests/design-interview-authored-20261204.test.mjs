import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Units whose generator-template questions were replaced by authored scenarios (2026-12-04 SLA round).
 * Registry: tests/fixtures/design-rewrites/*.json, one file per PR (no merge conflicts between PRs).
 * firstNumber is the first new question number; every number below it is retired and must not come back.
 */
const REWRITTEN = readdirSync(path.join(root, "tests/fixtures/design-rewrites"))
  .filter((name) => name.endsWith(".json")).sort()
  .flatMap((name) => JSON.parse(readFileSync(path.join(root, "tests/fixtures/design-rewrites", name), "utf8")));
test("rewritten-unit registry is not empty", () => assert.ok(REWRITTEN.length > 0));

const TEMPLATE_OPTION_IDS = new Set(["primary_decision", "unowned_shortcut", "unbounded_scale", "ignore_failure", "provider_trivia"]);
const TEMPLATE_TEXT = /design review focuses on|Two plausible components could own|The primary decision is|must address|has a clear requirement|Keep the scenario provider-neutral/i;

const ABSOLUTE_WORDS = /\b(always|never|nobody|no one|none of|impossible|guarantees? (?:that )?(?:no|every|all))\b/i;

function loadUnit({ bank, unit }) {
  const bankRoot = path.join(root, "content", bank);
  for (const node of readdirSync(bankRoot, { withFileTypes: true })) {
    if (!node.isDirectory()) continue;
    const file = path.join(bankRoot, node.name, `${unit}.json`);
    try { return JSON.parse(readFileSync(file, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  throw new Error(`unit file not found: ${unit}`);
}

for (const entry of REWRITTEN) {
  test(`${entry.unit}: authored questions replace the template and keep the unit size`, () => {
    const questions = loadUnit(entry);
    assert.equal(questions.length, entry.count, "question count is preserved");
    const numbers = questions.map((question) => Number(question.questionId.split("-i")[1]));
    assert.deepEqual(numbers, Array.from({ length: entry.count }, (_, index) => entry.firstNumber + index), "new IDs start above every retired ID");
    const optionTexts = new Set();
    const prompts = new Set();
    for (const question of questions) {
      const id = question.questionId;
      assert.equal(question.mentalUnitId, entry.unit, id);
      assert.equal(validateQuestion(question).valid, true, id);
      assert.equal(prompts.has(question.prompt), false, `${id}: prompt is unique`);
      prompts.add(question.prompt);
      const visible = JSON.stringify([question.prompt, question.interaction, question.feedback]);
      assert.doesNotMatch(visible, TEMPLATE_TEXT, `${id}: no generator template wording`);
      if (question.interaction.type !== "choice_single") continue;
      const options = question.interaction.options;
      assert.ok(options.length >= 4, `${id}: at least four options`);
      for (const option of options) {
        assert.equal(TEMPLATE_OPTION_IDS.has(option.optionId), false, `${id}: no template option id`);
        assert.equal(optionTexts.has(option.text), false, `${id}: option text is not reused inside the unit`);
        optionTexts.add(option.text);
      }
      const key = options.find((option) => option.optionId === question.answer.optionId);
      const wrong = options.filter((option) => option !== key);
      assert.ok(key, id);
      const wrongLengths = wrong.map((option) => option.text.length);
      assert.ok(key.text.length <= 1.15 * Math.max(...wrongLengths), `${id}: key is not clearly the longest option`);
      assert.ok(key.text.length >= 0.85 * Math.min(...wrongLengths), `${id}: key is not clearly the shortest option`);
      for (const option of wrong) assert.doesNotMatch(option.text, ABSOLUTE_WORDS, `${id}/${option.optionId}: distractor does not give itself away with an absolute word`);
      assert.equal(question.prompt.includes(key.text), false, `${id}: prompt does not contain the key`);
      assert.equal(scoreQuestion(question, question.answer).earnedPoints, 1, id);
      for (const option of wrong) {
        assert.equal(scoreQuestion(question, { type: "choice_single", optionId: option.optionId }).earnedPoints, 0, `${id}/${option.optionId}`);
        const message = question.feedback.messages.find((candidate) => candidate.targetId === option.optionId && candidate.kind === "wrong_option");
        assert.ok(message && message.text.length > 40, `${id}/${option.optionId}: wrong option has its own explanation`);
      }
      assert.equal(question.feedback.messages.length, wrong.length, `${id}: one message per wrong option`);
      assert.ok(question.feedback.reason.length > 60 && question.feedback.details.length > 200, `${id}: explanation teaches the trade-off`);
    }
  });
}
