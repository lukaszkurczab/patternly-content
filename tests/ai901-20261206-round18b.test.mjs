// AI-901 round 18b (2026-12-06): second, sharper full read of node N05 (B01-B14). Distractors that broke a requirement in the stem, invented platform
// mechanisms, or hid the problem were rewritten by idea; keys and decisions stay, so identities stay (N05-B09-Q109 and N05-B13-Q103/Q109 got a sharper
// stem for the same decision). Caricature and stem-conflicting phrases from the 15th sample are banned in the changed questions.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N05-B01-Q103", "N05-B01-Q110", "N05-B01-Q111", "N05-B01-Q205", "N05-B01-Q207", "N05-B01-Q208", "N05-B02-Q107", "N05-B03-Q104", "N05-B05-Q101", "N05-B05-Q102", "N05-B05-Q103", "N05-B05-Q104", "N05-B05-Q107", "N05-B05-Q205", "N05-B07-Q107", "N05-B07-Q111", "N05-B07-Q201", "N05-B07-Q209", "N05-B08-Q101", "N05-B08-Q102", "N05-B09-Q107", "N05-B09-Q109", "N05-B10-Q101", "N05-B10-Q104", "N05-B10-Q108", "N05-B10-Q109", "N05-B11-Q110", "N05-B12-Q102", "N05-B12-Q106", "N05-B12-Q109", "N05-B12-Q110", "N05-B13-Q103", "N05-B13-Q106", "N05-B13-Q108", "N05-B13-Q109", "N05-B13-Q110", "N05-B14-Q101", "N05-B14-Q103", "N05-B14-Q107", "N05-B14-Q111"];

test("round 18b: changed N05 questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 18b: sample-15 caricature phrases are gone from the N05 distractors", () => {
  const banned = /skip transcription|merges? short clips|audio analyzer, which returns no visual|rejected at creation|shown to end users|ignores glare|fewer fields need review|retry loop that resubmits|without separating speakers/iu;
  for (const question of bank.questions.filter((item) => item.questionId.startsWith("AI901-N05-"))) {
    for (const option of wrong(question)) assert.doesNotMatch(option.text, banned, `${question.questionId} ${option.optionId}`);
  }
});
