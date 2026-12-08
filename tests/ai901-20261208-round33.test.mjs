// AI-901 round 33 (2026-12-08): defects and doubts of the 27th sample, and a bank-wide pass on two patterns: a distractor that breaks an
// explicit requirement of the stem, and a stem that names the cause or criterion the key restates.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const CHANGED = ["N02-B02-Q101","N02-B04-Q109","N02-B04-Q111","N02-B07-Q101","N02-B08-Q105","N02-B08-Q106","N02-B08-Q108","N02-B08-Q111","N02-B09-Q101","N02-B09-Q103","N02-B09-Q104","N02-B09-Q109","N02-B10-Q110","N03-B01-Q103","N03-B01-Q106","N03-B01-Q112","N03-B02-Q102","N03-B02-Q107","N03-B02-Q111","N03-B03-Q111","N03-B04-Q103","N03-B04-Q104","N03-B04-Q108","N03-B05-Q105","N03-B05-Q112","N03-B06-Q101","N03-B06-Q109","N03-B06-Q111","N03-B07-Q109","N03-B07-Q112","N03-B09-Q104","N03-B09-Q108","N03-B12-Q104","N03-B12-Q106","N03-B12-Q109","N03-B13-Q107","N03-B16-Q112","N01-B01-Q016","N01-B01-Q017","N01-B01-Q018","N01-B01-Q019","N01-B02-Q121","N01-B03-Q014","N01-B03-Q019","N01-B03-Q024","N01-B04-Q103","N01-B04-Q107","N01-B05-Q107","N01-B06-Q014","N01-B09-Q102","N01-B10-Q207","N01-B10-Q114","N01-B11-Q014","N01-B12-Q204","N01-B12-Q105","N01-B12-Q107","N01-B12-Q111","N01-B12-Q112","N04-B01-Q103","N04-B02-Q204","N04-B04-Q106","N04-B04-Q109","N04-B05-Q212","N04-B05-Q104","N04-B05-Q205","N04-B05-Q109","N04-B05-Q210","N04-B06-Q103","N04-B06-Q104","N04-B06-Q105","N04-B06-Q109","N04-B07-Q102","N04-B07-Q103","N04-B07-Q106","N04-B07-Q108","N04-B10-Q101","N04-B10-Q203","N04-B10-Q108","N04-B10-Q110","N04-B10-Q111","N04-B11-Q101","N04-B11-Q104","N04-B11-Q111","N04-B12-Q101","N04-B12-Q102","N04-B12-Q105","N04-B12-Q211","N05-B01-Q102","N05-B02-Q102","N05-B02-Q108","N05-B02-Q111","N05-B03-Q102","N05-B03-Q108","N05-B03-Q110","N05-B03-Q111","N05-B04-Q111","N05-B05-Q205","N05-B05-Q107","N05-B05-Q110","N05-B06-Q103","N05-B06-Q106","N05-B06-Q110","N05-B06-Q111","N05-B07-Q104","N05-B09-Q104","N05-B10-Q107","N05-B11-Q108","N05-B12-Q106","N05-B13-Q104","N05-B14-Q202","N05-B14-Q104"];

test("round 33: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 33: sample-27 give-away stems are rephrased", () => {
  const giveaways = {
    "N01-B12-Q107": /belongs to another resource/iu,
    "N04-B10-Q108": /over an hour/iu,
    "N04-B04-Q109": /how certain/iu,
    "N02-B08-Q105": /how sure/iu,
    "N05-B06-Q111": /avoids? code changes/iu,
    "N04-B07-Q108": /answers come from/iu,
  };
  for (const [short, pattern] of Object.entries(giveaways)) assert.doesNotMatch(bank.byId.get(`AI901-${short}`).prompt, pattern, short);
});

test("round 33: thinned motifs (API key to Entra ID, agent not needed) no longer form the keys of the rewritten N03 items", () => {
  const keyText = (id) => { const question = bank.byId.get(`AI901-${id}`); return question.interaction.options.find(({ optionId }) => optionId === question.answer.optionId).text; };
  for (const id of ["N03-B01-Q112", "N03-B09-Q104"]) assert.doesNotMatch(keyText(id), /\b(Entra ID|managed identity)\b/iu, id);
  for (const id of ["N03-B12-Q104", "N03-B12-Q109"]) assert.doesNotMatch(keyText(id), /\bdirect (model )?call\b/iu, id);
});
