import assert from "node:assert/strict";
import test from "node:test";
import { validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-administrator-associate-az-104");

test("2026-12-04: AZ-104 distractors do not carry their own refutation before submission", () => {
  for (const question of bank.questions) {
    const messages = new Map(question.feedback.messages.map(({ targetId, text }) => [targetId, text]));
    for (const option of question.interaction.options) {
      if (option.optionId === question.answer.optionId || !option.text.includes(";")) continue;
      const feedback = (messages.get(option.optionId) ?? "").replace(/\.$/u, "").toLowerCase();
      assert.ok(!feedback || !option.text.toLowerCase().includes(feedback), `${question.questionId}/${option.optionId}: option text repeats its feedback`);
    }
  }
});

test("2026-12-04: repaired AZ-104 feedback starts each explanation as a sentence", () => {
  for (const question of bank.questions) {
    assert.equal(validateQuestion(question).valid, true, question.questionId);
    for (const { text } of question.feedback.messages) assert.doesNotMatch(text, /^[a-z]/u, question.questionId);
  }
});
