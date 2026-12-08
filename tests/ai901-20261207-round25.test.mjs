// AI-901 round 25 (2026-12-07): fixes after the 22nd independent sample (N02-N03 part): the key-only alternative in N03-B10-Q101 removed, key-only lists and two-part keys reshaped, doubtful distractors replaced; IDs unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N02-B01-Q108", "N02-B04-Q109", "N02-B04-Q110", "N03-B05-Q105", "N03-B06-Q112", "N03-B08-Q104", "N03-B10-Q101", "N03-B10-Q108", "N03-B11-Q106", "N03-B13-Q106", "N03-B14-Q111", "N03-B15-Q106", "N03-B16-Q110"];

test("round 25: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 25: sample-22 caricature phrases are gone from the changed distractors", () => {
  const banned = /or use a conversation stored by the service|Tools are the model with a different prompt|Rewrite the rules in capital letters|Mention the tool in the user/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
