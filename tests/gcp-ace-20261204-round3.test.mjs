import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("google-cloud-associate-cloud-engineer");
// Round 3 (2026-12-04): units reworked against the full rule set (fl.py). Extend as units are finished.
const ROUND3_UNITS = ["GCPACE-N18-", "GCPACE-N19-", "GCPACE-N20-", "GCPACE-N05-", "GCPACE-N04-B01", "GCPACE-N04-B02", "GCPACE-N04-B03", "GCPACE-N04-B04", "GCPACE-N04-B05"];
const ABSOLUTE = /\b(always|never|every|only|any|all|none|no|entirely|completely|automatically|guarantee[sd]?|impossible|cannot|must)\b/iu;
const units = bank.questions.filter((question) => ROUND3_UNITS.some((unit) => question.mentalUnitId.startsWith(unit)));
const terminal = (text) => (/[.?!;]$/u.test(text.trim()) ? text.trim().slice(-1) : "");

test("round 3 units are present", () => {
  assert.ok(units.length >= 780);
});

test("round 3 units carry no length, punctuation, absolute or short-feedback cue", () => {
  for (const question of units) {
    const options = question.interaction.options;
    const key = options.find((option) => option.optionId === question.answer.optionId).text;
    const wrong = options.filter((option) => option.optionId !== question.answer.optionId);
    const lengths = options.map((option) => option.text.length).sort((a, b) => a - b);
    if (key.length === lengths.at(-1) && key.length > lengths.at(-2)) assert.ok(key.length < 1.3 * lengths.at(-2), `${question.questionId}: key much longer than next option`);
    if (key.length === lengths[0] && key.length < lengths[1]) assert.ok(key.length > 0.75 * lengths[1], `${question.questionId}: key much shorter than next option`);
    assert.ok(wrong.filter((option) => terminal(option.text) !== terminal(key)).length < 2, `${question.questionId}: punctuation differs from key`);
    assert.ok(wrong.filter((option) => ABSOLUTE.test(option.text)).length < 2 || ABSOLUTE.test(key), `${question.questionId}: absolute-word cue`);
    const messages = new Map(question.feedback.messages.map((message) => [message.targetId, message.text]));
    const seen = new Set();
    for (const option of wrong) {
      const text = messages.get(option.optionId);
      assert.ok(text && text.split(/\s+/u).length >= 8, `${question.questionId}/${option.optionId}: wrong-option feedback too short`);
      assert.ok(!seen.has(text), `${question.questionId}: duplicate wrong-option feedback`);
      seen.add(text);
    }
  }
});
