// AI-901 round 18a (2026-12-06): second pass through N04 and N03-B15 after the fifteenth independent sample (10 defects).
// Distractors that broke a requirement of the stem (N04-B07-Q104 live, N04-B04-Q107 no personal values, N03-B15-Q112 "at once"),
// invented platform mechanisms (N04-B12-Q106, N04-B09-Q105) and cross-domain motifs (translation, sentiment, chat model, locale) were rewritten by idea.
// Only wording changed; every key and decision stays, so identities stay.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);
const CHANGED = ["N03-B15-Q101", "N03-B15-Q109", "N03-B15-Q112", "N04-B01-Q105", "N04-B01-Q107", "N04-B01-Q109", "N04-B01-Q110", "N04-B02-Q101", "N04-B02-Q107", "N04-B02-Q109", "N04-B03-Q102", "N04-B03-Q103", "N04-B03-Q104", "N04-B03-Q106", "N04-B03-Q107", "N04-B03-Q109", "N04-B04-Q107", "N04-B04-Q108", "N04-B05-Q107", "N04-B05-Q109", "N04-B06-Q101", "N04-B06-Q107", "N04-B06-Q109", "N04-B07-Q101", "N04-B07-Q102", "N04-B07-Q103", "N04-B07-Q104", "N04-B07-Q105", "N04-B07-Q106", "N04-B07-Q108", "N04-B07-Q109", "N04-B07-Q110", "N04-B07-Q111", "N04-B08-Q101", "N04-B08-Q108", "N04-B09-Q101", "N04-B09-Q103", "N04-B09-Q105", "N04-B09-Q110", "N04-B10-Q105", "N04-B12-Q101", "N04-B12-Q106", "N04-B12-Q108", "N04-B12-Q211"];

test("round 18a: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 18a: the three stem-conflict defects keep their requirement in the stem and in every distractor", () => {
  const live = bank.byId.get("AI901-N04-B07-Q104");
  assert.match(live.prompt, /live webinars in near real time/iu);
  for (const option of wrong(live)) assert.doesNotMatch(option.text, /after the webinar|afterward|recording/iu, option.optionId);
  const pii = bank.byId.get("AI901-N04-B04-Q107");
  for (const option of wrong(pii)) assert.doesNotMatch(option.text, /original (text|value)|raw entity|bold/iu, option.optionId);
  const refine = bank.byId.get("AI901-N03-B15-Q112");
  assert.doesNotMatch(refine.prompt, /at once/iu);
});
