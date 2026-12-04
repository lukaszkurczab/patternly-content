import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("claude-certified-architect-professional-certification");
const choice = bank.questions.filter((question) => question.interaction.type === "choice_single");

test("2026-12-04: no CCA-P single-choice key is 1.5x longer than the longest distractor", () => {
  for (const question of choice) {
    const key = question.interaction.options.find((option) => option.optionId === question.answer.optionId).text.length;
    const longest = Math.max(...question.interaction.options.filter((option) => option.optionId !== question.answer.optionId).map((option) => option.text.length));
    assert.ok(key < 1.5 * longest, question.questionId);
  }
});
