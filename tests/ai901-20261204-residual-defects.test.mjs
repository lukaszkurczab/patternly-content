import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const choice = bank.questions.filter((question) => question.interaction.type === "choice_single");

test("2026-12-04: no AI-901 question carries template traces", () => {
  assert.equal(choice.length, 752);
  for (const question of choice) {
    assert.doesNotMatch(question.prompt, /must address .* The team has a clear requirement/u, question.questionId);
    assert.doesNotMatch(question.prompt, /\bbefore changing the model\?$/u, question.questionId);
    for (const { text } of question.interaction.options) assert.doesNotMatch(text, /In this scenario,|Diagnose whether the observed symptom/u, question.questionId);
    for (const { text } of question.feedback.messages) assert.doesNotMatch(text, /It can look plausible because|It would become appropriate only if/u, question.questionId);
    assert.doesNotMatch(question.feedback.reason, /The accepted choice applies/u, question.questionId);
  }
});

test("2026-12-04: every wrong-option message explains why, and messages differ per option", () => {
  for (const question of choice) {
    const messages = question.feedback.messages.map(({ text }) => text);
    for (const text of messages) assert.ok(text.length >= 25, `${question.questionId}: wrong-option message is too short to teach: ${text}`);
    assert.equal(new Set(messages).size, messages.length, `${question.questionId}: distinct wrong-option messages`);
  }
});

test("2026-12-04: the key is never conspicuously longer than every distractor", () => {
  const cue = choice.filter((question) => {
    const lengths = question.interaction.options.map(({ optionId, text }) => [optionId, text.length]);
    const key = lengths.find(([id]) => id === question.answer.optionId)[1];
    return key >= 1.5 * Math.max(...lengths.filter(([id]) => id !== question.answer.optionId).map(([, length]) => length));
  });
  assert.deepEqual(cue.map(({ questionId }) => questionId), []);
});
