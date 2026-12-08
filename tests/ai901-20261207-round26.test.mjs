// AI-901 round 26 (2026-12-07): fixes after the second Fable sample: five defects and sixteen doubts; stale rationales and errorCorrection texts that named removed options; three speech questions whose scenario and key repeated the microphone/noise motif got new decisions, so they have new identities and the old ones are retired (CONTENT-HISTORY-01).
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N01-B01-Q015", "N01-B01-Q021", "N01-B01-Q022", "N01-B01-Q023", "N01-B02-Q016", "N01-B02-Q018", "N01-B02-Q115", "N01-B03-Q018", "N01-B03-Q020", "N01-B08-Q114", "N01-B10-Q101", "N01-B11-Q107", "N02-B02-Q113", "N02-B06-Q111", "N02-B07-Q110", "N02-B08-Q112", "N03-B02-Q111", "N03-B03-Q111", "N03-B04-Q101", "N03-B04-Q105", "N03-B06-Q108", "N03-B06-Q110", "N03-B06-Q111", "N03-B06-Q112", "N03-B07-Q109", "N03-B09-Q112", "N04-B01-Q109", "N04-B05-Q205", "N04-B06-Q107", "N04-B06-Q111", "N04-B07-Q207", "N04-B10-Q110", "N04-B10-Q203", "N04-B12-Q207", "N05-B03-Q111", "N05-B06-Q106", "N05-B07-Q111", "N05-B09-Q109", "N05-B10-Q104"];

test("round 26: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 26: Fable-2 caricature phrases are gone from the changed distractors", () => {
  const banned = /present it as current|confident date without a citation|Blanket restoration|Copying Language API responses|nightly|checked against the company.s vendor registry/iu;
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    for (const option of wrong(bank.byId.get(id))) assert.doesNotMatch(option.text, banned, `${id} ${option.optionId}`);
  }
});

test("round 26: the changed decisions have new identities and the old ones are retired", () => {
  for (const id of ["AI901-N04-B07-Q107", "AI901-N04-B10-Q103", "AI901-N04-B12-Q107"]) assert.equal(bank.byId.has(id), false, id);
  for (const id of ["AI901-N04-B07-Q207", "AI901-N04-B10-Q203", "AI901-N04-B12-Q207"]) assert.ok(bank.byId.get(id), id);
});

test("round 26: no rationale still names the removed restoration option", () => {
  assert.doesNotMatch(bank.byId.get("AI901-N01-B01-Q023").feedback.reason, /Blanket restoration/iu);
  for (const question of bank.byId.values()) {
    const ec = question.feedback?.details?.errorCorrection;
    if (ec !== undefined) assert.equal(ec.trim(), question.feedback.messages.map(({ text }) => text).join(" ").trim(), question.questionId);
  }
});
