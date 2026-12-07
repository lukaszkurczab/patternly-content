// AI-901 round 24 (2026-12-07): fixes after the 21st independent sample (N02-N03 part): doubtful distractors replaced, stems that echoed the key reworded, and key lengths rebalanced so that the key is strictly the longest or shortest option in a larger share of units; IDs unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N02-B03-Q102", "N02-B05-Q104", "N02-B05-Q111", "N02-B05-Q112", "N02-B06-Q108", "N02-B06-Q110", "N02-B06-Q111", "N02-B06-Q112", "N02-B07-Q101", "N02-B07-Q110", "N02-B08-Q103", "N02-B08-Q113", "N03-B03-Q108", "N03-B04-Q211", "N03-B05-Q106", "N03-B05-Q112", "N03-B06-Q108", "N03-B06-Q110", "N03-B07-Q103", "N03-B07-Q110", "N03-B08-Q110", "N03-B09-Q103", "N03-B10-Q105", "N03-B11-Q110", "N03-B12-Q106", "N03-B13-Q105", "N03-B13-Q106", "N03-B13-Q112", "N03-B15-Q104", "N03-B15-Q105", "N03-B15-Q110", "N03-B15-Q112", "N03-B16-Q104", "N03-B16-Q106"];

test("round 24: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    const question = bank.byId.get(id);
    assert.ok(question, id);
    assert.equal(validateQuestion(question).valid, true, id);
    const correct = question.interaction.options.filter(({ optionId }) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct.map(({ optionId }) => optionId), [question.answer.optionId], id);
    for (const option of wrong(question)) {
      const message = question.feedback.messages.find((candidate) => candidate.targetId === option.optionId);
      assert.ok(message && message.text.split(/\s+/u).length >= 8, `${id} ${option.optionId}`);
    }
    assert.equal(hasFailureMarkerCue(question), false, id);
    assert.equal(hasGrammarFormCue(question), false, id);
    assert.equal(hasRationaleTailCue(question), false, id);
  }
});

test("round 24: sample-21 caricature phrases are gone from the changed distractors", () => {
  const banned = /Cut answers at 300 characters|resend the same prompt|Requests are served for a grace period|Requests fall back to the default deployment/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
