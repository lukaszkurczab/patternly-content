import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("aws-certified-solutions-architect-associate");

test("2026-12-04: SAA prompts end the scenario sentence before the question", () => {
  for (const question of bank.questions) assert.doesNotMatch(question.prompt, /[a-z0-9)] (Which|What|How) /u, question.questionId);
});

test("2026-12-04: SAA feedback does not expose internal snake_case decision tags", () => {
  for (const question of bank.questions) {
    for (const text of [question.feedback.reason, ...question.feedback.messages.map(({ text }) => text)]) {
      assert.doesNotMatch(text, /^(This option ignores the|The decision preserves the (stated )?)[a-z0-9]+_[a-z0-9_]+ /u, question.questionId);
    }
  }
});
