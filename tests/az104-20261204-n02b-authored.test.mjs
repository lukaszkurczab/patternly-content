import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-administrator-associate-az-104");
const scope = bank.questions.filter((question) => /^AZ104-N02-B0[5-9]$/u.test(question.mentalUnitId));
const off = /\b(poem|headset|fonts?|colou?r theme|dark theme|logo|icons?|browser tab|background music|screenshot|wallpaper|invoice)\b/iu;

test("2026-12-04: AZ-104 n02b scope is present", () => {
  assert.ok(scope.length > 0);
});

test("2026-12-04: AZ-104 n02b keys are not the clearly longest option", () => {
  for (const question of scope) {
    const lengths = question.interaction.options.map((option) => [option.optionId, option.text.length]);
    const key = lengths.find(([id]) => id === question.answer.optionId)[1];
    const longestWrong = Math.max(...lengths.filter(([id]) => id !== question.answer.optionId).map(([, length]) => length));
    assert.ok(key < 1.3 * longestWrong, `${question.questionId}: key ${key} vs longest distractor ${longestWrong}`);
  }
});

test("2026-12-04: AZ-104 n02b wrong options are distinct and carry a concrete reason", () => {
  for (const question of scope) {
    const texts = question.interaction.options.map((option) => option.text.trim().toLowerCase());
    assert.equal(new Set(texts).size, texts.length, `${question.questionId}: duplicate options`);
    const messages = new Map(question.feedback.messages.map(({ targetId, text }) => [targetId, text]));
    for (const option of question.interaction.options) {
      if (option.optionId === question.answer.optionId) continue;
      const message = messages.get(option.optionId) ?? "";
      assert.ok(message.split(/\s+/u).length >= 8, `${question.questionId}/${option.optionId}: wrong-option message is too short`);
      assert.doesNotMatch(option.text, off, `${question.questionId}/${option.optionId}: off-topic distractor`);
    }
  }
});
