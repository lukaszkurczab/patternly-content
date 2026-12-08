// AI-901 round 27 (2026-12-07): full pass over N01-N05 with the Fable criterion (two distractors rejected without topic knowledge, stem giving the key, explanation not matching the options) plus the defects of the 23rd sample part 1; IDs unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N01-B01-Q017", "N01-B08-Q101", "N01-B08-Q106", "N01-B09-Q103", "N01-B10-Q101", "N01-B11-Q108", "N02-B04-Q111", "N02-B08-Q108", "N02-B09-Q102", "N02-B09-Q103", "N02-B09-Q109", "N02-B10-Q104", "N02-B10-Q108", "N03-B06-Q101", "N03-B06-Q105", "N03-B06-Q106", "N03-B09-Q104", "N03-B09-Q112", "N03-B10-Q112", "N03-B12-Q111", "N03-B14-Q105", "N03-B14-Q106", "N03-B15-Q110", "N03-B16-Q107", "N04-B01-Q108", "N04-B02-Q110", "N04-B05-Q109", "N04-B06-Q111", "N04-B07-Q106", "N04-B10-Q109", "N04-B11-Q101", "N05-B02-Q104", "N05-B06-Q201", "N05-B10-Q106", "N05-B11-Q105", "N05-B11-Q106", "N05-B13-Q106"];

test("round 27: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 27: sample-23 caricature phrases are gone from the changed distractors", () => {
  const banned = /let the core system convert the types|Let the model choose field names|Answer briefly so there is less room|including internal ones|before the instructions, unmarked|Shorten the email so it contains fewer/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
