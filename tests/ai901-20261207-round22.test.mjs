// AI-901 round 22 (2026-12-07): fixes after the 19th independent sample (N02-N03 part): stems that named the solution were reworded, caricature pairs next to one plausible option replaced by new ideas, because-clauses only in distractors removed; IDs unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N02-B02-Q109", "N02-B03-Q106", "N02-B03-Q108", "N02-B04-Q203", "N02-B06-Q109", "N02-B06-Q112", "N02-B07-Q108", "N02-B08-Q111", "N02-B09-Q102", "N02-B09-Q106", "N02-B09-Q110", "N02-B10-Q108", "N03-B01-Q103", "N03-B02-Q102", "N03-B05-Q103", "N03-B05-Q104", "N03-B05-Q107", "N03-B05-Q111", "N03-B06-Q101", "N03-B06-Q102", "N03-B07-Q105", "N03-B07-Q107", "N03-B09-Q105", "N03-B09-Q112", "N03-B10-Q107", "N03-B12-Q111", "N03-B15-Q107", "N03-B16-Q104", "N03-B16-Q109"];

test("round 22: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 22: sample-19 caricature phrases are gone from the changed distractors", () => {
  const banned = /train a new vision model from scratch|Write rules for each store|infers the parameters from it|trial and error during its first calls|after the month closes|multi-agent workflow that checks each sentence|Send it right away/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
