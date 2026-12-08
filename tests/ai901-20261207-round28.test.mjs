// AI-901 round 28 (2026-12-07): defects and doubts of the 23rd sample parts 2-3 plus a stricter second pass over N01 and N05 (do-nothing markers, options that worsen what the stem asks to reduce, stems that give the key); IDs unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N01-B01-Q016", "N01-B01-Q019", "N01-B01-Q020", "N01-B01-Q021", "N01-B01-Q022", "N01-B02-Q016", "N01-B02-Q113", "N01-B02-Q115", "N01-B02-Q120", "N01-B02-Q121", "N01-B02-Q123", "N01-B02-Q124", "N01-B03-Q015", "N01-B03-Q018", "N01-B03-Q019", "N01-B03-Q020", "N01-B03-Q122", "N01-B04-Q014", "N01-B04-Q101", "N01-B04-Q102", "N01-B04-Q103", "N01-B04-Q106", "N01-B04-Q107", "N01-B04-Q108", "N01-B04-Q109", "N01-B04-Q112", "N01-B05-Q014", "N01-B05-Q101", "N01-B05-Q102", "N01-B05-Q103", "N01-B05-Q105", "N01-B05-Q106", "N01-B05-Q107", "N01-B05-Q109", "N01-B05-Q111", "N01-B05-Q112", "N01-B06-Q102", "N01-B06-Q106", "N01-B06-Q111", "N01-B06-Q112", "N01-B07-Q101", "N01-B07-Q102", "N01-B07-Q103", "N01-B07-Q108", "N01-B08-Q103", "N01-B08-Q112", "N01-B08-Q114", "N01-B09-Q014", "N01-B09-Q101", "N01-B09-Q104", "N01-B09-Q108", "N01-B10-Q101", "N01-B10-Q102", "N01-B10-Q104", "N01-B10-Q105", "N01-B10-Q108", "N01-B10-Q109", "N01-B10-Q112", "N01-B10-Q207", "N01-B11-Q101", "N01-B11-Q106", "N01-B11-Q107", "N01-B11-Q112", "N01-B12-Q201", "N01-B12-Q204", "N03-B02-Q103", "N03-B02-Q111", "N03-B09-Q108", "N03-B12-Q103", "N04-B03-Q106", "N04-B10-Q203", "N04-B11-Q102", "N05-B01-Q103", "N05-B01-Q104", "N05-B01-Q106", "N05-B01-Q110", "N05-B01-Q207", "N05-B02-Q101", "N05-B02-Q104", "N05-B02-Q105", "N05-B02-Q107", "N05-B02-Q108", "N05-B02-Q109", "N05-B02-Q111", "N05-B03-Q104", "N05-B03-Q105", "N05-B03-Q106", "N05-B03-Q107", "N05-B03-Q108", "N05-B03-Q109", "N05-B03-Q110", "N05-B04-Q103", "N05-B04-Q106", "N05-B04-Q210", "N05-B05-Q109", "N05-B06-Q106", "N05-B06-Q107", "N05-B06-Q109", "N05-B06-Q201", "N05-B06-Q202", "N05-B08-Q108", "N05-B09-Q104", "N05-B09-Q108", "N05-B10-Q103", "N05-B11-Q103", "N05-B11-Q104", "N05-B11-Q106", "N05-B11-Q108", "N05-B11-Q109", "N05-B12-Q101", "N05-B12-Q102", "N05-B12-Q110", "N05-B13-Q105", "N05-B13-Q107", "N05-B13-Q108", "N05-B14-Q105", "N05-B14-Q108", "N05-B14-Q109", "N05-B14-Q110"];

test("round 28: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 28: sample-23b caricature phrases are gone from the changed distractors", () => {
  const banned = /keep logging as now|keep logging full prompts|with the user.s identifiers|grant the whole team Contributor|Release the assistant as it is|without prompts or model versions|infer a typical total|best guess as the final total|history stored in browser cookies/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
