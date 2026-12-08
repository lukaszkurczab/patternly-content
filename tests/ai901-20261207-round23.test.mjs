// AI-901 round 23 (2026-12-07): fixes after the 20th independent sample (N02-N03 part): keys that were two-part, lists or much longer than the distractors were reshaped, stems that named the answer were reworded, invented since/because clauses removed; IDs unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N02-B01-Q105", "N02-B02-Q105", "N02-B03-Q102", "N02-B04-Q113", "N02-B06-Q112", "N02-B07-Q111", "N02-B07-Q113", "N02-B08-Q112", "N02-B09-Q107", "N02-B10-Q103", "N03-B01-Q102", "N03-B01-Q110", "N03-B01-Q112", "N03-B02-Q102", "N03-B02-Q108", "N03-B02-Q201", "N03-B03-Q106", "N03-B03-Q109", "N03-B04-Q112", "N03-B05-Q112", "N03-B06-Q105", "N03-B08-Q105", "N03-B08-Q111", "N03-B10-Q108", "N03-B10-Q109", "N03-B10-Q111", "N03-B12-Q104", "N03-B12-Q112", "N03-B13-Q105", "N03-B13-Q106", "N03-B13-Q110", "N03-B15-Q106", "N03-B16-Q106", "N03-B16-Q112"];

test("round 23: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 23: sample-20 caricature phrases are gone from the changed distractors", () => {
  const banned = /Cache the last successful answer|Tools choose which model answers|Mark the newest answer with a highlight|without any link/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
