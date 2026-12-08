// AI-901 round 21 (2026-12-07): fixes after the 18th independent sample (N02-N03 part): karikatury z markerem porażki, fałszywe 'which/because' tylko w dystraktorach,
// treść zdradzająca klucz i klucze wyraźnie najdłuższe zostały przepisane; klucze i decyzje bez zmian, więc identyfikatory bez zmian.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N02-B02-Q112", "N02-B03-Q111", "N02-B04-Q108", "N02-B05-Q104", "N02-B06-Q111", "N02-B07-Q105", "N02-B07-Q112", "N02-B08-Q107", "N02-B09-Q109", "N02-B09-Q112", "N02-B10-Q102", "N02-B10-Q103", "N02-B10-Q106", "N02-B10-Q111", "N03-B02-Q104", "N03-B02-Q110", "N03-B03-Q111", "N03-B04-Q103", "N03-B04-Q105", "N03-B05-Q106", "N03-B07-Q110", "N03-B08-Q102", "N03-B09-Q109", "N03-B09-Q111", "N03-B10-Q104", "N03-B10-Q107", "N03-B11-Q102", "N03-B11-Q103", "N03-B12-Q102", "N03-B12-Q104", "N03-B12-Q108", "N03-B12-Q109", "N03-B12-Q112", "N03-B13-Q106", "N03-B15-Q102", "N03-B15-Q112", "N03-B16-Q110"];

test("round 21: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 21: sample-18 caricature phrases are gone from the changed distractors", () => {
  const banned = /10,000 documents in one|one long prompt that holds|disk space is used up|no retention period defined in advance|Both endpoints accept project operations|reduce the need for evaluation|Trust files from signed-in users/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
