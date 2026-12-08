// AI-901 round 19 (2026-12-07): fixes after the 16th independent sample (4 defects, 18 doubtful) plus a sharper re-read of the units that held them.
// Caricature distractors (finish reason, version retirement, tool-vs-model, key in browser) were rewritten by idea; stems that gave the key away were
// reworded; keys and decisions stay, so identities stay.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N01-B04-Q014", "N01-B04-Q101", "N01-B06-Q105", "N01-B06-Q107", "N01-B11-Q104", "N02-B06-Q101", "N02-B09-Q104", "N02-B09-Q105", "N03-B10-Q105", "N03-B11-Q104", "N03-B11-Q106", "N03-B14-Q101", "N03-B14-Q104", "N03-B14-Q110", "N03-B16-Q108", "N03-B16-Q109", "N03-B16-Q111", "N04-B05-Q107", "N04-B06-Q110", "N04-B06-Q111", "N04-B10-Q102", "N05-B06-Q103", "N05-B10-Q106"];

test("round 19: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 19: sample-16 caricature phrases are gone from the changed distractors", () => {
  const banned = /accept it as a complete answer|retry the identical request|no output token limit at all|delete it immediately|keep each agent version indefinitely|separate config script|temperature has to be set in the portal rather than in code/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
