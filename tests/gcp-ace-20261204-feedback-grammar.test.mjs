import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("google-cloud-associate-cloud-engineer");
// GCPACE-N01-B04 is byte-pinned to an earlier baseline by content-builder.test.mjs (question relations); its wording repair needs that pin moved first.
const pinned = (question) => question.questionId.startsWith("gcp-ace-gcpace-n01-b04-");

test("2026-12-04: GCP wrong-option feedback no longer splices option text into a broken template", () => {
  for (const question of bank.questions.filter((question) => !pinned(question))) {
    for (const { text } of question.feedback.messages ?? []) {
      assert.doesNotMatch(text, /because it would /u, question.questionId);
      assert.doesNotMatch(text, /^This option selects /u, question.questionId);
    }
  }
});

test("2026-12-04: quoted feedback names the option it explains", () => {
  for (const question of bank.questions) {
    const options = new Map(question.interaction.options.map(({ optionId, text }) => [optionId, text.replace(/\.$/u, "")]));
    for (const { targetId, text } of question.feedback.messages ?? []) {
      if (!text.startsWith("“")) continue;
      assert.ok(text.startsWith(`“${options.get(targetId)}”`), `${question.questionId}/${targetId}`);
    }
  }
});

test("2026-12-04: decisive-condition details are full sentences", () => {
  for (const question of bank.questions.filter((question) => !pinned(question))) {
    const { boundaryOrTradeoff, errorCorrection, mechanismOrProperty } = question.feedback.details;
    if (typeof mechanismOrProperty === "string" && /The decisive boundary here is /u.test(mechanismOrProperty)) assert.match(boundaryOrTradeoff, /[.!?]$/u, question.questionId);
    if (typeof errorCorrection === "string") assert.doesNotMatch(errorCorrection, /decision\. [a-z]/u, question.questionId);
  }
});
