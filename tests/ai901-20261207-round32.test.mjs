// AI-901 round 32 (2026-12-07): defects and doubts of the 26th sample, a bank-wide pass on stems that give the key away (a stem
// word repeated only in the key), and neutral option IDs for the old N01-B01/B02/B03 items whose IDs named the idea of an option.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N02-B01-Q104","N02-B01-Q107","N02-B01-Q112","N02-B02-Q103","N02-B02-Q113","N02-B03-Q107","N02-B03-Q112","N02-B04-Q203","N02-B04-Q105","N02-B04-Q106","N02-B04-Q107","N02-B05-Q105","N02-B05-Q112","N02-B06-Q103","N02-B06-Q108","N02-B07-Q105","N02-B07-Q106","N02-B07-Q108","N02-B07-Q113","N02-B08-Q111","N02-B09-Q106","N02-B10-Q103","N02-B10-Q107","N02-B10-Q111","N02-B10-Q113","N03-B01-Q101","N03-B02-Q201","N03-B02-Q102","N03-B02-Q103","N03-B02-Q109","N03-B02-Q111","N03-B03-Q202","N03-B03-Q103","N03-B03-Q112","N03-B04-Q110","N03-B04-Q112","N03-B05-Q109","N03-B06-Q102","N03-B06-Q107","N03-B06-Q108","N03-B06-Q111","N03-B06-Q112","N03-B07-Q103","N03-B07-Q106","N03-B08-Q106","N03-B08-Q109","N03-B09-Q107","N03-B10-Q106","N03-B10-Q107","N03-B10-Q108","N03-B11-Q101","N03-B11-Q107","N03-B12-Q103","N03-B13-Q105","N03-B13-Q110","N03-B14-Q107","N03-B14-Q111","N03-B16-Q105","N03-B16-Q109","N01-B01-Q015","N01-B01-Q020","N01-B02-Q016","N01-B04-Q104","N01-B04-Q105","N01-B04-Q106","N01-B04-Q107","N01-B05-Q111","N01-B06-Q108","N01-B07-Q101","N01-B08-Q108","N01-B08-Q114","N01-B09-Q111","N01-B10-Q106","N01-B10-Q109","N01-B10-Q114","N01-B11-Q107","N01-B12-Q105","N01-B12-Q114","N04-B01-Q104","N04-B01-Q106","N04-B01-Q107","N04-B01-Q110","N04-B02-Q101","N04-B02-Q204","N04-B03-Q101","N04-B03-Q109","N04-B04-Q102","N04-B04-Q107","N04-B04-Q109","N04-B05-Q212","N04-B05-Q106","N04-B06-Q104","N04-B06-Q109","N04-B07-Q207","N04-B07-Q110","N04-B08-Q101","N04-B08-Q102","N04-B08-Q108","N04-B09-Q103","N04-B09-Q211","N04-B10-Q203","N04-B10-Q105","N04-B11-Q101","N04-B12-Q101","N04-B12-Q102","N04-B12-Q211","N05-B01-Q103","N05-B01-Q110","N05-B02-Q105","N05-B03-Q101","N05-B03-Q103","N05-B03-Q110","N05-B03-Q111","N05-B04-Q103","N05-B04-Q106","N05-B05-Q103","N05-B05-Q107","N05-B05-Q111","N05-B06-Q105","N05-B07-Q201","N05-B07-Q103","N05-B07-Q111","N05-B08-Q102","N05-B08-Q107","N05-B08-Q109","N05-B09-Q103","N05-B09-Q104","N05-B09-Q108","N05-B10-Q108","N05-B11-Q108","N05-B12-Q104","N05-B13-Q101","N05-B13-Q108","N05-B13-Q111","N05-B14-Q105","N05-B14-Q106","N05-B14-Q107","N05-B14-Q108"];

test("round 32: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 32: option IDs are neutral letters, so no ID names the idea of its option", () => {
  for (const question of bank.questions) {
    for (const { optionId } of question.interaction.options ?? []) assert.match(optionId, /^(?:[a-z]\d{2}_\d{2}_|r\d+_)?[a-h]$/u, `${question.questionId} ${optionId}`);
  }
});

test("round 32: sample-26 give-away stems are rephrased", () => {
  const giveaways = { "N04-B03-Q109": /summari[sz]ed/iu, "N05-B14-Q106": /deployment-related/iu, "N04-B10-Q203": /does not list/iu, "N01-B04-Q105": /What is wrong/iu };
  for (const [short, pattern] of Object.entries(giveaways)) assert.doesNotMatch(bank.byId.get(`AI901-${short}`).prompt, pattern, short);
});
