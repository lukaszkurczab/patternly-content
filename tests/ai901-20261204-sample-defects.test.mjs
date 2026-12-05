import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const choice = bank.questions.filter((question) => question.interaction.type === "choice_single");
const absolute = /\b(always|never|every|only|any|all|none|nothing|no one|impossible|cannot|guarantee[sd]?|completely|entirely|without considering|regardless)\b/iu;
const split = (question) => {
  const key = question.interaction.options.find(({ optionId }) => optionId === question.answer.optionId).text;
  const wrong = question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId).map(({ text }) => text);
  return { key, wrong };
};

test("2026-12-04 sample audit: key punctuation matches distractors", () => {
  for (const question of choice) {
    const { key, wrong } = split(question);
    const keyDot = key.trimEnd().endsWith(".");
    assert.ok(wrong.filter((text) => text.trimEnd().endsWith(".") !== keyDot).length < 2, question.questionId);
  }
});

test("2026-12-04 sample audit: key length stays within 0.75x-1.3x of the nearest distractor", () => {
  for (const question of choice) {
    const { key, wrong } = split(question);
    const near = wrong.reduce((best, text) => (Math.abs(text.length - key.length) < Math.abs(best.length - key.length) ? text : best));
    assert.ok(key.length < 1.3 * near.length && key.length > 0.75 * near.length, question.questionId);
  }
});

test("2026-12-04 sample audit: at most one distractor carries an absolute while the key does not", () => {
  for (const question of choice) {
    const { key, wrong } = split(question);
    if (absolute.test(key)) continue;
    assert.ok(wrong.filter((text) => absolute.test(text)).length < 2, question.questionId);
  }
});

test("2026-12-04 sample audit: Foundry Project Manager does not manage models", () => {
  // 2026-12-05: Q205 (Account Owner for deployments only) retired; Learn pages disagree on deployment rights,
  // so Q305 asks for the one role both pages give deployments plus agent building.
  const q305 = bank.byId.get("AI901-N03-B01-Q305");
  assert.ok(q305);
  assert.match(split(q305).key, /^Foundry Owner$/u);
  for (const retired of ["AI901-N03-B01-Q105", "AI901-N03-B01-Q205"]) assert.equal(bank.byId.has(retired), false, retired);
  const q111 = bank.byId.get("AI901-N03-B01-Q111");
  for (const message of q111.feedback.messages) assert.doesNotMatch(message.text, /Project Manager includes creating/u);
});
