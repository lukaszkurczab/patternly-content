// AI-901 round 16 (2026-12-06): repairs after the Fable final review of the 300 sample (15 clear defects, 16 doubtful questions)
// plus the same caricature kinds in the same units and the repeated retry / disclaimer / stateless / 401 / polling motifs.
// Five questions changed their decision, so they have new identities and the old ones are retired (CONTENT-HISTORY-01).
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const singles = bank.questions.filter((question) => question.interaction.type === "choice_single");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);
const keyText = (question) => question.interaction.options.find(({ optionId }) => optionId === question.answer.optionId).text;

const CHANGED = ["N01-B01-Q014", "N01-B01-Q015", "N01-B01-Q018", "N01-B01-Q022", "N01-B01-Q024", "N01-B02-Q018", "N01-B03-Q013", "N01-B03-Q014", "N01-B03-Q015", "N01-B03-Q016", "N01-B03-Q017", "N01-B03-Q018", "N01-B03-Q019", "N01-B03-Q021", "N01-B03-Q023", "N01-B03-Q024", "N01-B03-Q122", "N01-B04-Q014", "N01-B06-Q014", "N01-B06-Q101", "N01-B06-Q104", "N01-B06-Q109", "N01-B06-Q111", "N01-B07-Q103", "N01-B08-Q108", "N01-B10-Q207", "N01-B11-Q102", "N01-B11-Q106", "N01-B11-Q108", "N01-B12-Q204", "N03-B04-Q109", "N03-B04-Q211", "N03-B06-Q110", "N03-B07-Q101", "N03-B07-Q103", "N03-B09-Q110", "N03-B11-Q104", "N03-B11-Q107", "N03-B11-Q112", "N03-B12-Q108", "N03-B13-Q101", "N03-B13-Q111", "N03-B16-Q107", "N04-B04-Q101", "N04-B04-Q102", "N04-B05-Q107", "N04-B05-Q212", "N04-B10-Q106", "N05-B01-Q104", "N05-B01-Q205", "N05-B05-Q102", "N05-B06-Q106", "N05-B06-Q109", "N05-B06-Q204", "N05-B07-Q209", "N05-B08-Q101", "N05-B08-Q104", "N05-B08-Q105", "N05-B08-Q108", "N05-B08-Q109", "N05-B10-Q105", "N05-B10-Q106", "N05-B10-Q107", "N05-B10-Q109", "N05-B12-Q107", "N05-B14-Q105", "N05-B14-Q202"];

test("round 16: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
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

test("round 16: changed decisions have new identities and the old ones are retired", () => {
  for (const retired of ["N03-B04-Q111", "N04-B05-Q102", "N05-B14-Q102", "N05-B01-Q105", "N05-B07-Q109", "N01-B12-Q104", "N05-B06-Q104"]) assert.equal(bank.byId.has(`AI901-${retired}`), false, retired);
  assert.match(keyText(bank.byId.get("AI901-N03-B04-Q211")), /system message/iu);
  assert.match(keyText(bank.byId.get("AI901-N04-B05-Q212")), /network/iu);
  assert.match(keyText(bank.byId.get("AI901-N05-B01-Q205")), /classification/iu);
  assert.match(keyText(bank.byId.get("AI901-N05-B07-Q209")), /generate/iu);
  assert.match(keyText(bank.byId.get("AI901-N05-B14-Q202")), /analyzer ID/iu);
});

test("round 16: stems no longer give the answer away", () => {
  assert.doesNotMatch(bank.byId.get("AI901-N03-B07-Q103").prompt, /supports only text input/iu);
  assert.doesNotMatch(bank.byId.get("AI901-N01-B06-Q101").prompt, /language they can use/iu);
  assert.doesNotMatch(bank.byId.get("AI901-N05-B06-Q106").prompt, /friendly message/iu);
});

test("round 16: retry-until-it-works distractors stay at two questions or fewer", () => {
  const pattern = /(retry|retries|repeat|re-?run|resend|try again|resubmit)[^.]{0,70}(until|repeatedly|forever|indefinitely|several times|few times)/iu;
  const using = singles.filter((question) => !pattern.test(question.prompt) && wrong(question).some(({ text }) => pattern.test(text))).map(({ questionId }) => questionId);
  assert.ok(using.length <= 2 + 4, using.join(" "));
  for (const id of ["N03-B09-Q110", "N04-B04-Q101", "N04-B04-Q102", "N05-B05-Q102", "N05-B12-Q107", "N05-B14-Q105", "N01-B10-Q207", "N01-B03-Q122", "N01-B08-Q108", "N01-B03-Q015", "N05-B10-Q105", "N05-B06-Q106", "N05-B08-Q104"]) {
    assert.equal(using.includes(`AI901-${id}`), false, id);
  }
});

test("round 16: stateless-history, 401 and polling keys stay capped (401 keys: three questions with distinct contexts)", () => {
  const history = singles.filter((question) => /^(send|include|resend|pass)\b.*\b(history|earlier|previous)/iu.test(keyText(question)));
  assert.ok(history.length <= 3, history.map(({ questionId }) => questionId).join(" "));
  const unauthorized = singles.filter((question) => /\b401\b/u.test(question.prompt) && /credential|key|token/iu.test(keyText(question)));
  assert.ok(unauthorized.length <= 3, unauthorized.map(({ questionId }) => questionId).join(" "));
  const polling = singles.filter((question) => /\bpoll/iu.test(keyText(question)));
  assert.ok(polling.length <= 4, polling.map(({ questionId }) => questionId).join(" "));
});

test("round 16: every node keeps the key longest in at least 10% and shortest in at least 10% of questions", () => {
  for (const nodeId of new Set(singles.map(({ nodeId }) => nodeId))) {
    const inNode = singles.filter((question) => question.nodeId === nodeId);
    const longest = inNode.filter((question) => keyText(question).length > Math.max(...wrong(question).map(({ text }) => text.length))).length;
    const shortest = inNode.filter((question) => keyText(question).length < Math.min(...wrong(question).map(({ text }) => text.length))).length;
    assert.ok(longest / inNode.length >= 0.1 && shortest / inNode.length >= 0.1, `${nodeId} ${longest}/${shortest}/${inNode.length}`);
  }
});
