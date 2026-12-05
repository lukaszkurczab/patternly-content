// AI-901 round 8 (2026-12-05): targeted repairs after the seventh independent 300-question sample.
// Wording-only repairs keep their ids. Three questions of the "text-only model receives photos" motif changed their decision,
// so they have new identities and the old ones are retired (CONTENT-HISTORY-01).
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const get = (id) => {
  const question = bank.byId.get(id);
  assert.ok(question, `${id} exists`);
  return question;
};
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);
const keyText = (question) => question.interaction.options.find(({ optionId }) => optionId === question.answer.optionId).text;
const message = (question, optionId) => question.feedback.messages.find((candidate) => candidate.targetId === optionId).text;
const singles = bank.questions.filter((question) => question.interaction.type === "choice_single");

const REPAIRED = [
  "N05-B10-Q106", "N02-B08-Q104", "N04-B08-Q107", "N01-B04-Q101", "N01-B04-Q105", "N01-B03-Q016", "N01-B12-Q014", "N02-B03-Q113",
  "N05-B13-Q109", "N01-B12-Q103", "N01-B05-Q014", "N02-B02-Q106", "N03-B02-Q101", "N03-B02-Q109", "N03-B03-Q103", "N03-B03-Q110",
  "N03-B04-Q103", "N03-B05-Q102", "N03-B05-Q103", "N03-B14-Q112", "N01-B05-Q108", "N01-B07-Q106", "N01-B11-Q014", "N04-B11-Q104",
  "N04-B11-Q106", "N04-B11-Q109", "N05-B01-Q111", "N05-B14-Q103", "N02-B02-Q102", "N03-B03-Q108", "N05-B10-Q107", "N05-B12-Q103",
  "N05-B12-Q106", "N04-B10-Q111", "N05-B07-Q106", "N01-B08-Q114", "N01-B10-Q114", "N01-B10-Q207",
].map((id) => `AI901-${id}`);

test("round 8: repaired questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
  for (const id of REPAIRED) {
    const question = get(id);
    assert.equal(validateQuestion(question).valid, true, id);
    const correct = question.interaction.options.filter(({ optionId }) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct.map(({ optionId }) => optionId), [question.answer.optionId], id);
    for (const option of wrong(question)) assert.ok(message(question, option.optionId).split(/\s+/u).length >= 8, `${id} ${option.optionId}`);
    assert.equal(hasFailureMarkerCue(question), false, id);
    assert.equal(hasGrammarFormCue(question), false, id);
    assert.equal(hasRationaleTailCue(question), false, id);
  }
});

test("round 8: changed decisions use new identities and retire the old ones", () => {
  for (const retired of ["AI901-N01-B08-Q014", "AI901-N01-B10-Q014", "AI901-N01-B10-Q107"]) assert.equal(bank.byId.has(retired), false, retired);
  assert.match(keyText(get("AI901-N01-B08-Q114")), /training data/u);
  assert.match(keyText(get("AI901-N01-B10-Q114")), /tool calling/u);
  assert.match(keyText(get("AI901-N01-B10-Q207")), /structured outputs/u);
});

test("round 8: the text-only-model-receives-photos motif and its stock distractors are capped", () => {
  const motif = singles.filter((question) => /text-only|supports only text input/iu.test(question.prompt) && /image|photo|scanned/iu.test(question.prompt));
  assert.ok(motif.length <= 2, motif.map(({ questionId }) => questionId).join(" "));
  const base64 = singles.filter((question) => wrong(question).some(({ text }) => /base64/iu.test(text) && /prompt/iu.test(text)));
  assert.ok(base64.length <= 1, base64.map(({ questionId }) => questionId).join(" "));
  const describe = singles.filter((question) => wrong(question).some(({ text }) => /describe (each|the) (photo|uploaded image)/iu.test(text)));
  assert.ok(describe.length <= 1, describe.map(({ questionId }) => questionId).join(" "));
});

test("round 8: to-verify items from the seventh sample are resolved", () => {
  assert.doesNotMatch(wrong(get("AI901-N01-B04-Q101")).map(({ text }) => text).join(" "), /in the prompt|troubleshooting is easier/iu);
  assert.doesNotMatch(wrong(get("AI901-N01-B04-Q105")).map(({ text }) => text).join(" "), /billed|auditing/iu);
  assert.doesNotMatch(wrong(get("AI901-N01-B03-Q016")).map(({ text }) => text).join(" "), /even though|empty category/iu);
  assert.doesNotMatch(wrong(get("AI901-N01-B12-Q014")).map(({ text }) => text).join(" "), /Owner/u);
  assert.doesNotMatch(wrong(get("AI901-N02-B03-Q113")).map(({ text }) => text).join(" "), /learn from each correction/iu);
  assert.doesNotMatch(keyText(get("AI901-N05-B13-Q109")), /output follows the content/iu);
  assert.doesNotMatch(wrong(get("AI901-N01-B12-Q103")).map(({ text }) => text).join(" "), /regenerated/iu);
  assert.doesNotMatch(wrong(get("AI901-N01-B05-Q014")).map(({ text }) => text).join(" "), /most common user group|fairness metrics/iu);
  assert.doesNotMatch(wrong(get("AI901-N05-B10-Q106")).map(({ text }) => text).join(" "), /enough, so|resolution/iu);
});

test("round 8: no option in the bank carries a rationale tail cue", () => {
  const hits = singles.filter((question) => hasRationaleTailCue(question)).map(({ questionId }) => questionId);
  assert.deepEqual(hits, []);
});
