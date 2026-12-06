// AI-901 round 17 (2026-12-06): caricature-detector flags after round 16 (retry/do-nothing/failure-marker/stem-conflict distractors) rewritten by idea,
// plus the same caricature kinds in the flagged units. Only distractor wording changed; every key and decision stays, so identities stay.
// Judged as false flags and left unchanged: N02-B05-Q110 (data residency as a compliance misconception), N03-B06-Q110 (schema-only fix),
// N05-B14-Q105 (status succeeded read as complete).
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N01-B01-Q013", "N01-B01-Q015", "N01-B01-Q017", "N01-B01-Q022", "N01-B01-Q024", "N01-B03-Q014", "N01-B03-Q015", "N01-B03-Q122", "N01-B06-Q014", "N01-B06-Q101", "N01-B06-Q104", "N01-B06-Q106", "N01-B06-Q107", "N02-B08-Q101", "N04-B05-Q104", "N04-B05-Q111", "N04-B05-Q212", "N04-B06-Q101", "N04-B06-Q106", "N05-B01-Q101", "N05-B12-Q102", "N05-B12-Q108", "N05-B12-Q109", "N05-B14-Q106"];

test("round 17: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 17: caricature phrases are gone from the rewritten distractors", () => {
  const banned = /until it works|nothing else|treat the issue as closed|drop the rest|let the downstream service infer|keep the applicant view unchanged|and leave recommendations unlabeled/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});
