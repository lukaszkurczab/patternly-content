// AI-901 round 20 (2026-12-07): fixes after the 17th independent sample (N01-N03 part) plus a sharper re-read of the units that held defects or doubts.
// Caricature distractors (finish reason, version retirement, tool-vs-model, key in browser) were rewritten by idea; stems that gave the key away were
// reworded; keys and decisions stay, so identities stay.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N03-B16-Q107", "N02-B02-Q111", "N02-B04-Q107", "N02-B05-Q109", "N02-B06-Q109", "N02-B06-Q110", "N02-B07-Q102", "N02-B07-Q105", "N02-B07-Q111", "N02-B09-Q105", "N03-B01-Q112", "N03-B07-Q107", "N03-B08-Q102", "N03-B08-Q109", "N03-B09-Q105", "N03-B09-Q112", "N03-B10-Q107", "N03-B11-Q103", "N03-B12-Q103", "N03-B12-Q104", "N03-B12-Q108", "N03-B12-Q109", "N03-B15-Q111", "N01-B01-Q016", "N01-B01-Q017", "N01-B01-Q020", "N01-B03-Q013", "N01-B03-Q023", "N01-B05-Q103", "N01-B05-Q111", "N01-B09-Q103", "N01-B09-Q109", "N01-B12-Q109"];

test("round 20: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 20: sample-17 caricature phrases are gone from the changed distractors", () => {
  const banned = /no output token limit at all|Auto-remove reports|Reinstall the audio drivers|one-word title for the image|unrelated subjects so that|best guess of what the tool would have returned/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
