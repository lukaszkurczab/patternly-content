import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const trackId = "microsoft-azure-ai-fundamentals-ai-901";
const bank = await loadCurrentQuestionBank(trackId);
const rewritten = bank.questions.filter(({ questionId }) => /^AI901-N01-B(?:0[4-9]|1[0-2])-Q1\d\d$/u.test(questionId));
const templateStem = /must address .* The team has a clear requirement/u;

test("2026-12-04: AI-901 N01 B04-B12 template questions are replaced by authored ones", () => {
  // 2026-12-05 (round 8): B10-Q107 retired (replaced by Q207); B08-Q014 and B10-Q014 retired and replaced by Q114.
  // 2026-12-05 (round 10): B07-Q107 retired (replaced by Q207, review of a new use).
  // 2026-12-06 (round 16): B12-Q104 retired (replaced by Q204, 403 instead of 401).
  assert.equal(rewritten.length, 98);
  for (const question of rewritten) {
    assert.doesNotMatch(question.prompt, templateStem, question.questionId);
    for (const { text } of question.interaction.options) assert.doesNotMatch(text, /In this scenario,/u, question.questionId);
    assert.doesNotMatch(question.feedback.reason, /The accepted choice applies/u, question.questionId);
    for (const { text } of question.feedback.messages) assert.doesNotMatch(text, /It can look plausible because it addresses part of/u, question.questionId);
    const retired = question.questionId.replace(/-Q1(\d\d)$/u, "-Q0$1");
    assert.equal(bank.byId.has(retired), false, `${retired} is retired, not reused for a different question`);
  }
  for (const question of bank.questions.filter(({ mentalUnitId }) => /^AI901-N01-B(?:0[4-9]|1[0-2])$/u.test(mentalUnitId))) {
    assert.doesNotMatch(question.prompt, templateStem, question.questionId);
  }
});

test("2026-12-04: each rewritten N01 question is valid, has one key, and explains every wrong option", () => {
  for (const question of rewritten) {
    assert.equal(validateQuestion(question).valid, true, question.questionId);
    const optionIds = question.interaction.options.map(({ optionId }) => optionId);
    assert.equal(optionIds.length, 4, question.questionId);
    const correct = optionIds.filter((optionId) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct, [question.answer.optionId], question.questionId);
    const wrong = optionIds.filter((optionId) => optionId !== question.answer.optionId).sort();
    assert.deepEqual(question.feedback.messages.map(({ targetId }) => targetId).sort(), wrong, question.questionId);
    for (const { text } of question.feedback.messages) assert.ok(question.feedback.details.errorCorrection.includes(text), `${question.questionId}: errorCorrection explains every distractor`);
  }
});

test("2026-12-04: the N01 key is rarely the conspicuously longest option", () => {
  const conspicuous = rewritten.filter((question) => {
    const lengths = new Map(question.interaction.options.map(({ optionId, text }) => [optionId, text.length]));
    const key = lengths.get(question.answer.optionId);
    const longestOther = Math.max(...[...lengths].filter(([id]) => id !== question.answer.optionId).map(([, length]) => length));
    return key > 1.3 * longestOther;
  });
  assert.ok(conspicuous.length <= rewritten.length * 0.08, `${conspicuous.length} keys are over 1.3x the longest distractor`);
});
