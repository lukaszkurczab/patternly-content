// Quality ratchet: units declared "done" in config/quality-ratchet/<bankId>.json must keep passing the
// authoring-cue detectors (ported from scripts/content-audit/cert-quality/fl.py and flags.py).
// The ratchet only prevents regressions; it does not replace reading the questions.
// File format: {"bankId": "<track dir>", "units": ["<mentalUnitId>", ...], "rules": [optional extra rules]}  (a unit entry also matches "<entry>-..." ids).
// Extra rules are opt-in per bank: shared_opening, feedback_mismatch, stock_distractor, short_reason, cue_words_extended,
// distractor_template, caricature_phrase, self_refuting_phrase, sequence_cue, padding_tail, repeated_motif, feedback_drift, exam_meta,
// distractor_motif, failure_marker, grammar_form_cue, rationale_tail_cue, repeated_key_motif, key_only_term, stem_phrase_key_only, self_contradiction. Optional "ruleUnits": {"<rule>": ["<unit prefix>", ...]} limits a rule to some units
// while a bank is being cleaned node by node (a rule without an entry applies to every unit).
// Optional "nodeRules": ["node_key_length_floor"] checks each node (question.nodeId) of the whole bank: the key is strictly the
// longest option in >= 10% and strictly the shortest option in >= 10% of its choice_single questions.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { EXTRA_RULES, LIMITS, buildKeyMotifIndex, buildKeyOnlyTermIndex, keySimilarity, NODE_RULES, nodeKeyLengthFloor, ROOT, buildIndexes, buildMotifIndex, buildStemCueIndex, stemPhraseKeyOnly, isBareProductName, buildTemplateIndex, extraDefects, isSingle, keyShares, loadBank, questionDefects, rulesForUnit } from "./helpers/quality-ratchet-detectors.mjs";

const RATCHET_DIR = path.join(ROOT, "config", "quality-ratchet");

const ratchetFiles = (await readdir(RATCHET_DIR)).filter((name) => name.endsWith(".json")).sort();

test("quality ratchet has at least one bank file", () => {
  assert.ok(ratchetFiles.length > 0);
});

const synthetic = (key, wrong, messages) => ({
  questionId: "synthetic-001",
  mentalUnitId: "SYN-B01",
  answer: { optionId: "A", type: "choice_single" },
  interaction: { type: "choice_single", options: [key, ...wrong].map((text, index) => ({ optionId: "ABCD"[index], text })) },
  feedback: { messages: wrong.map((_, index) => ({ kind: "wrong_option", targetId: "BCD"[index], text: messages[index] })) },
});
const GOOD_MESSAGE = "This option names a real control but it does not apply to the scenario described here.";

test("detectors fire on synthetic cues and stay quiet on a clean question", () => {
  const empty = { exact: new Map(), stock: new Map() };
  const clean = synthetic("Grant the role on the project", ["Bind it at the folder level", "Assign it to the bucket", "Use the basic editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.deepEqual(questionDefects(clean, empty), []);
  const longKey = synthetic("Grant the role on the project and add a condition on the resource name", ["Grant it on the folder", "Grant it on the bucket", "Use the editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(questionDefects(longKey, empty).includes("len_long"));
  const cue = synthetic("Grant the role on the project", ["Grant the role only on the folder", "Grant the role on the bucket", "Grant the basic editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(questionDefects(cue, empty).includes("cue_word_only_in_distractors"));
  const prefix = synthetic("Grant the role on the project", ["Use the editor role on the folder", "Use the editor role on the bucket", "Grant the basic role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(questionDefects(prefix, empty).includes("shared_prefix"));
  const punct = synthetic("Grant the role on the project.", ["Grant the role on the folder", "Grant the role on the bucket", "Grant the basic editor role"], ["Too short", GOOD_MESSAGE, GOOD_MESSAGE + " also"]);
  const found = questionDefects(punct, empty);
  assert.ok(found.includes("punct_mismatch") && found.includes("short_feedback:B"));
  assert.deepEqual(keyShares([clean, longKey]), { longest: 1, shortest: 0 });
  // The generic synthetic message mentions none of its option's words, so feedback_drift is checked separately below.
  assert.deepEqual(extraDefects(clean, EXTRA_RULES).filter((defect) => defect !== "short_reason" && !defect.startsWith("feedback_drift")), []);
  const opening = synthetic("Grant the role on the project", ["Agreed; bind it at the folder", "Agreed; assign it to the bucket", "Agreed; use the editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(extraDefects(opening, ["shared_opening"]).includes("shared_opening"));
  const mismatch = synthetic("Use the invoice analyzer", ["Use the receipt analyzer", "Use a layout model", "Use a read model"], ["An invoice analyzer extracts the wrong fields for this kind of document.", GOOD_MESSAGE, GOOD_MESSAGE + " also"]);
  mismatch.prompt = "A team processes purchase documents.";
  assert.ok(extraDefects(mismatch, ["feedback_mismatch"]).includes("feedback_mismatch:B"));
  const stock = synthetic("Ground the answers in the policy index", ["Lower the temperature of the model", "Fine-tune the model", "Add more examples"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  stock.prompt = "Answers ignore the policy.";
  assert.ok(extraDefects(stock, ["stock_distractor"]).includes("stock_distractor"));
  const caricature = synthetic("Grant the role on the project", ["Hide the audit log so that nobody sees the change", "Grant it on the bucket", "Use the editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  caricature.prompt = "Who may read the data?";
  assert.ok(extraDefects(caricature, ["caricature_phrase"]).includes("caricature_phrase"));
  const templated = [1, 2, 3].map((index) => ({ ...synthetic("Grant the role on the project", ["Send the audit logs to several extra services", "Grant it on the bucket", "Use the editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]), questionId: `synthetic-00${index}`, prompt: "Who may read the data?" }));
  const templateIndex = buildTemplateIndex(templated);
  assert.ok(extraDefects(templated[0], ["distractor_template"], templateIndex).includes("distractor_template"));
  assert.deepEqual(extraDefects(templated[0], ["distractor_template"], buildTemplateIndex(templated.slice(0, 2))), []);
  assert.deepEqual(rulesForUnit({ rules: ["caricature_phrase", "short_reason"], ruleUnits: { caricature_phrase: ["X-N01"] } }, "X-N02-B01"), ["short_reason"]);
  const must = synthetic("Grant the role on the project", ["The role must be granted on the folder", "Grant it on the bucket", "Use the editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(extraDefects(must, ["cue_words_extended"]).includes("cue_word_only_in_distractors"));
  // Round-5 rules (fourth AI-901 sample): a message left over from a replaced option, exam meta-comments, unit motif families.
  const drift = synthetic("Information kept between turns", ["The number of messages a user may send per minute", "The agent's tool list", "The reply token cap"], ["A color theme is a display preference of the interface; agent state is information carried across turns so later requests make sense.", GOOD_MESSAGE + " tool", GOOD_MESSAGE + " token"]);
  drift.prompt = "What does state mean for a conversational agent?";
  assert.ok(extraDefects(drift, ["feedback_drift"]).includes("feedback_drift:B"));
  const onTopic = synthetic("Information kept between turns", ["The number of messages a user may send per minute", "The agent's tool list", "The reply token cap"], ["A message rate limit is a usage quota; agent state is information carried across turns so later requests make sense.", "The tool list is configuration, not what the agent remembers between turns.", "A reply token cap is a generation setting, not state."]);
  onTopic.prompt = drift.prompt;
  assert.deepEqual(extraDefects(onTopic, ["feedback_drift"]), []);
  const meta = synthetic("Grant the role on the project", ["Bind it at the folder level", "Assign it to the bucket", "Use the basic editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  meta.feedback.details = { boundaryOrTradeoff: "Expect questions to test selection, not parameter tuning." };
  assert.ok(extraDefects(meta, ["exam_meta"]).includes("exam_meta"));
  assert.deepEqual(extraDefects(clean, ["exam_meta"]), []);
  const motifQuestions = [1, 2, 3].map((index) => ({ ...synthetic("Name an owner who reviews the flagged cases", [`Let the model vendor handle case ${index}`, `Check the bucket ${index}`, `Use the editor role ${index}`], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]), questionId: `synthetic-01${index}`, prompt: "Who reviews the flagged cases?" }));
  assert.ok(extraDefects(motifQuestions[0], ["distractor_motif"], new Map(), buildMotifIndex(motifQuestions)).includes("distractor_motif"));
  assert.deepEqual(extraDefects(motifQuestions[0], ["distractor_motif"], new Map(), buildMotifIndex(motifQuestions.slice(0, 2))), []);
  // Round-6 rule (fifth AI-901 sample): >= 2 distractors announce their own failure while the key does not.
  const marked = synthetic("Review flagged alerts and tune the threshold", ["Detections are exact in clear photos", "Discard low scores and skip the review", "Use a larger camera sensor"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  marked.prompt = "Which statement about detections is realistic?";
  assert.ok(extraDefects(marked, ["failure_marker"]).includes("failure_marker"));
  assert.deepEqual(extraDefects({ ...marked, prompt: "Detections are never exact. Which step should the team skip?" }, ["failure_marker"]), []);
  assert.deepEqual(extraDefects(clean, ["failure_marker"]), []);
  // Round-7 markers (sixth AI-901 sample): "later" plus "without other checks" now counts as two marked distractors.
  const later = synthetic("Check purpose and consent, and mask personal details", ["Upload the emails first and ask customers later", "Remove names and then use the emails without other checks", "Confirm the storage region"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  later.prompt = "Which step should come first?";
  assert.ok(extraDefects(later, ["failure_marker"]).includes("failure_marker"));
  // grammar_form_cue: the key is the only noun phrase among imperatives (and the reverse); dual-use words need a determiner.
  const nounKey = synthetic("A retention policy that deletes chats after 30 days", ["Keep chats indefinitely", "Encrypt the chats at rest", "Anonymize the chats weekly"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(extraDefects(nounKey, ["grammar_form_cue"]).includes("grammar_form_cue"));
  const verbKey = synthetic("Ground it in the real policy", ["A larger model", "Examples of good replies", "A disclaimer under each answer"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(extraDefects(verbKey, ["grammar_form_cue"]).includes("grammar_form_cue"));
  const adjective = synthetic("Lower latency and cost for a narrow task", ["Answers to open-ended questions", "The newest world knowledge", "Better free-form chat"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.deepEqual(extraDefects(adjective, ["grammar_form_cue"]), []);
  assert.deepEqual(extraDefects(clean, ["grammar_form_cue"]), []);
  // rationale_tail_cue (seventh AI-901 sample): justification tails on distractors only, or on the key only.
  const msgs = [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"];
  const tailOnDistractors = synthetic("Supported formats at an adequate sample rate", ["Stereo files, since two channels give more accuracy", "Low-bitrate MP3, since speech needs little detail", "Very short clips of a few seconds"], msgs);
  assert.ok(extraDefects(tailOnDistractors, ["rationale_tail_cue"]).includes("rationale_tail_cue"));
  const tailOnKey = synthetic("Layout and Markdown output, since search needs text and structure", ["Forty separate fields per clause", "Parties and dates only", "A type label per contract"], msgs);
  assert.ok(extraDefects(tailOnKey, ["rationale_tail_cue"]).includes("rationale_tail_cue"));
  // False alarms handled in the detector: a key with its own second clause, a Yes/No answer, and ", as" without a verb.
  const keyClause = synthetic("Creating a deployment is control plane; sending a chat request is data plane", ["Both are data plane, because the portal hides it", "Sending a chat request is control plane, as inference uses managed resources", "Creating a deployment is data plane"], msgs);
  assert.deepEqual(extraDefects(keyClause, ["rationale_tail_cue"]), []);
  const yesNo = synthetic("No, a single model call with clear instructions is enough", ["Yes, because a chatbot needs an agent loop", "Yes, because rewriting requires external tools", "No, but it needs retrieval"], msgs);
  assert.deepEqual(extraDefects(yesNo, ["rationale_tail_cue"]), []);
  const asNoun = synthetic("In the structured JSON result, as field values for the analyzed content", ["The Operation-Location header", "The analyzer definition", "The deployment configuration page"], msgs);
  assert.deepEqual(extraDefects(asNoun, ["rationale_tail_cue"]), []);
  assert.deepEqual(extraDefects(clean, ["rationale_tail_cue"]), []);
  // repeated_key_motif (eighth AI-901 sample): the same or nearly the same key in >= 3 questions; transcription vs translation stay apart.
  const keyed = (index, key) => ({ ...synthetic(key, ["Use the editor role", "Grant it on the bucket", "Bind it at the folder"], msgs), questionId: `synthetic-k${index}` });
  const keyTriple = [keyed(1, "The endpoint, the deployment name, and a credential."), keyed(2, "The project endpoint, a credential, and the deployment name for the model."), keyed(3, "The endpoint, the deployment name, and a way to authenticate.")];
  const keyMotifs = buildMotifIndex(keyTriple);
  assert.ok(extraDefects(keyTriple[0], ["repeated_key_motif"], new Map(), keyMotifs).includes("repeated_key_motif"));
  assert.deepEqual(extraDefects(keyTriple[0], ["repeated_key_motif"], new Map(), buildMotifIndex(keyTriple.slice(0, 2))), []);
  assert.ok(keySimilarity("Speech translation.", "Speech transcription that distinguishes speakers.") < 0.6);
  assert.equal(buildKeyMotifIndex([keyed(4, "Key phrase extraction."), keyed(5, "Sentiment analysis of reviews."), keyed(6, "Named entity recognition.")]).size, 0);
  // key_only_term (ninth AI-901 sample): a word in the key of >= 4 questions of one unit and in none of their distractors.
  const unitKey = (index, key, wrong = ["Retrain the model on new cases", "Add more routing categories", "Wait for complaints to arrive"]) => ({ ...synthetic(key, wrong, msgs), questionId: `synthetic-o${index}` });
  const ownerKeys = ["Name an owner for refunds", "Give routing errors an owner", "An owner tracks false positives", "Appoint an owner for appeals"];
  const owners = ownerKeys.map((key, index) => unitKey(index, key));
  assert.deepEqual(extraDefects(owners[0], ["key_only_term"], new Map(), buildMotifIndex(owners)), ["key_only_term:owner"]);
  assert.deepEqual(extraDefects(owners[0], ["key_only_term"], new Map(), buildMotifIndex(owners.slice(0, 3))), []);
  // The word also in a distractor of one question drops that question out of the group, and the group falls under 4.
  const shared = [...owners.slice(0, 3), unitKey(3, ownerKeys[3], ["Let the product owner decide later", "Add more routing categories", "Wait for complaints to arrive"])];
  assert.equal(buildKeyOnlyTermIndex(shared).size, 0);
  // Groups are per unit, and short or stop words never count.
  assert.equal(buildKeyOnlyTermIndex(owners.map((question, index) => ({ ...question, mentalUnitId: `SYN-B0${index}` }))).size, 0);
  assert.equal(buildKeyOnlyTermIndex([1, 2, 3, 4].map((index) => unitKey(index, `Use it and log ${index}`))).size, 0);
  // Bank level (eleventh AI-901 sample): a stem in the key of >= 6 questions across units and in distractors of <= 1/5 of them;
  // "only" counts at this level although it is a stop word for the unit rule.
  const spread = (keys, wrongs = []) => keys.map((key, index) => ({ ...unitKey(index, key, wrongs[index]), questionId: `synthetic-r${index}`, mentalUnitId: `SYN-B0${index}` }));
  const repKeys = ["Score prompts on representative inputs", "Pick the cheapest on representative batches", "Test representative photos first", "Compare models with representative tickets", "Measure recall over representative samples", "Review representative transcripts weekly"];
  assert.deepEqual([...buildKeyOnlyTermIndex(spread(repKeys)).get("synthetic-r0")], ["repres"]);
  assert.equal(buildKeyOnlyTermIndex(spread(repKeys.slice(0, 5))).size, 0);
  const repShared = ["Test on representative data after launch", "Add more routing categories", "Wait for complaints to arrive"];
  assert.equal(buildKeyOnlyTermIndex(spread(repKeys, [repShared, repShared])).size, 0);
  assert.equal(buildKeyOnlyTermIndex(spread(repKeys, [repShared])).size, 5);
  const onlyKeys = ["Send only needed fields", "Retry only transient errors", "Answer only from files", "Log only error codes", "Call tools only when needed", "Keep only required data"];
  assert.ok([...buildKeyOnlyTermIndex(spread(onlyKeys)).values()].every((stems) => stems.has("only")));
  const selfRefuting = synthetic("Read the job log, then rerun the failed copy", ["Rerun the copy without reading the job log", "Raise the copy bandwidth cap", "Recreate the destination container"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  selfRefuting.prompt = "A copy job failed.";
  assert.ok(extraDefects(selfRefuting, ["self_refuting_phrase"]).includes("self_refuting_phrase"));
  assert.deepEqual(extraDefects(clean, ["self_refuting_phrase", "padding_tail", "repeated_motif"]), []);
  const sequence = synthetic("Create the vault, enable protection, run a backup, then verify the restore point", ["Create the vault and run a backup", "Enable protection on the VM", "Run a backup from the VM blade"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  sequence.prompt = "What sequence protects the VM?";
  assert.deepEqual(extraDefects(sequence, ["sequence_cue"]), ["sequence_cue:steps", "sequence_cue:verify"]);
  const balanced = synthetic("Create the vault, enable protection, run a backup, then verify the restore point", ["Enable protection, create the vault, run a backup, then verify the restore point", "Create the vault, run a backup, enable protection, then confirm the job", "Create the vault, enable protection, skip the first backup, then review the policy"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  balanced.prompt = "What sequence protects the VM?";
  assert.deepEqual(extraDefects(balanced, ["sequence_cue"]), []);
  const padded = synthetic("Grant the role on the project", ["Grant it on the bucket, and then move on to the next change in the backlog", "Grant it on the folder", "Use the editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(extraDefects(padded, ["padding_tail"]).includes("padding_tail"));
  // Natural endings are not padding: only the explicit glued tails count.
  const natural = synthetic("Grant the role on the project", ["Grant it on the bucket and remove the old assignment afterwards.", "Change the default tier and expect the blob to move at once.", "Issue the token so the operator can reuse it later on."], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.deepEqual(extraDefects(natural, ["padding_tail"]), []);
  const nightly = synthetic("Grant the role on the project", ["Grant it on the folder, and move the app after a nightly check", "Grant it on the bucket", "Use the editor role"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  assert.ok(extraDefects(nightly, ["padding_tail"]).includes("padding_tail"));
  const motif = synthetic("Read the extension status on the VM", ["Resize the VM so that the extension has more memory", "Reinstall the agent", "Restart the VM"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]);
  motif.prompt = "An extension failed to install.";
  assert.deepEqual(extraDefects(motif, ["repeated_motif"]), ["repeated_motif:resize"]);
});

test("self_contradiction flags a distractor whose own words cancel each other", () => {
  const msgs = [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"];
  const cases = [
    "Apply a ReadOnly lock so updates stay allowed while deletion is blocked.",
    "Permanently delete the object to release the UPN, restore it, then validate it.",
    "Apply a CanNotDelete lock so that changes are blocked in the same way as deletes.",
    "Enable the methods, have users register, then count disabled methods as registered.",
    "Attach a static public IP and have clients use it as the private address.",
    "The single registered method is counted twice to meet the requirement.",
  ];
  for (const text of cases) {
    const question = synthetic("Apply a CanNotDelete lock on the database", [text, "Assign the Reader role", "Turn on soft delete"], msgs);
    question.prompt = "Operators may update a database, but deletion must be blocked.";
    assert.deepEqual(extraDefects(question, ["self_contradiction"]), ["self_contradiction"], text);
  }
  // Plausible but false claims stay quiet: a lock blocking the wrong plane, ReadOnly permitting reads, a key with the pair.
  const plausible = synthetic("ReadOnly permits reads while blocking control-plane updates and deletes", ["ReadOnly protects the data inside the resource rather than its settings", "ReadOnly permits reads but blocks control-plane updates for non-owners", "CanNotDelete stays on the resource it is set on"], msgs);
  plausible.prompt = "What does a ReadOnly lock do?";
  assert.deepEqual(extraDefects(plausible, ["self_contradiction"]), []);
  const stemExempt = synthetic("Explain that the object cannot return", ["Permanently delete the object, then restore it", "Wait for retention", "Recreate it"], msgs);
  stemExempt.prompt = "A teammate plans to permanently delete the object and then restore it. What happens?";
  assert.deepEqual(extraDefects(stemExempt, ["self_contradiction"]), []);
});

test("stem_phrase_key_only flags a rare stem word that only the key repeats", () => {
  const messages = [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"];
  const cue = { ...synthetic("The data tier is a single-zone dependency", ["Add an availability set to the web tier", "Raise the database SKU", "Fix the load balancer probe"], messages), prompt: "Web VMs are healthy, but the single-zone database is down. What is the flaw?" };
  const filler = Array.from({ length: 6 }, (_, index) => ({ ...synthetic("Grant the role on the project", ["Bind it at the folder level", "Assign it to the bucket", "Use the basic editor role"], messages), questionId: `filler-${index}`, prompt: "Which database role fits?" }));
  const index = buildStemCueIndex([cue, ...filler]);
  assert.deepEqual(stemPhraseKeyOnly(cue, index), ["single-zone"]);
  assert.ok(extraDefects(cue, ["stem_phrase_key_only"], new Map(), new Map(), index).includes("stem_phrase_key_only"));
  // The same word in one distractor clears the cue; boundary stems and common words are not judged.
  const shared = { ...cue, interaction: { ...cue.interaction, options: cue.interaction.options.map((option) => (option.optionId === "C" ? { ...option, text: "Raise the single-zone database SKU" } : option)) } };
  assert.deepEqual(stemPhraseKeyOnly(shared, buildStemCueIndex([shared, ...filler])), []);
  assert.deepEqual(stemPhraseKeyOnly({ ...cue, prompt: "What is the boundary between a single-zone and a zonal design?" }, index), []);
  const common = Array.from({ length: 10 }, (_, i) => ({ ...cue, questionId: `common-${i}` }));
  assert.deepEqual(stemPhraseKeyOnly(cue, buildStemCueIndex([...common, ...filler])), []);
  assert.deepEqual(extraDefects(cue, ["stem_phrase_key_only"]), [], "without an index the rule stays quiet");
});

test("repeated bare product names are allowed only when the key is also a bare product name", () => {
  assert.ok(isBareProductName("Cloud Run services") && isBareProductName("A GKE Standard cluster") && isBareProductName("Compute Engine MIGs"));
  assert.ok(!isBareProductName("Use Cloud Run services") && !isBareProductName("Compute Engine with startup scripts") && !isBareProductName("Cloud Run services.") && !isBareProductName("A managed instance group"));
  const product = (id, key) => ({ ...synthetic(key, ["Cloud Run services", "Compute Engine MIGs", "GKE Autopilot"], [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"]), questionId: id });
  const bank = [product("p-1", "GKE Standard"), product("p-2", "App Engine standard"), product("p-3", "Cloud Run jobs")];
  const indexes = buildIndexes(bank);
  assert.ok(!questionDefects(bank[0], indexes).includes("repeated_distractor"));
  const sentenceKey = product("p-4", "Run the API on GKE Standard");
  assert.ok(questionDefects(sentenceKey, buildIndexes([...bank, sentenceKey])).includes("repeated_distractor"));
});

test("node_key_length_floor flags a node whose key is never strictly the shortest (or longest) option", () => {
  const messages = [GOOD_MESSAGE, GOOD_MESSAGE + " too", GOOD_MESSAGE + " also"];
  const node = (nodeId, index, key, wrong) => ({ ...synthetic(key, wrong, messages), questionId: `synthetic-${nodeId}-${index}`, nodeId });
  // Node "mid": the key is always a middle-length option, so neither share reaches the floor.
  const mid = Array.from({ length: 10 }, (_, index) => node("mid", index, "Grant the role on the project", ["Use the role", "Grant the role on the whole folder", "Grant the viewer role on the bucket here"]));
  // Node "mixed": 1 of 10 keys strictly longest, 1 of 10 strictly shortest (exactly the 10% floor), 1 tie that counts for neither.
  const mixed = Array.from({ length: 10 }, (_, index) => node("mixed", index, "Grant the role on the project", ["Use the role", "Grant the role on the whole folder", "Grant the viewer role on the bucket here"]));
  mixed[0] = node("mixed", 0, "Grant the role on the project and on the folder above it", ["Use the role", "Grant the role on the whole folder", "Grant the viewer role on the bucket"]);
  mixed[1] = node("mixed", 1, "Grant it", ["Use the role", "Grant the role on the whole folder", "Grant the viewer role on the bucket here"]);
  mixed[2] = node("mixed", 2, "Use the role", ["Use the tags", "Grant the role on the whole folder", "Grant the viewer role on the bucket here"]);
  const report = nodeKeyLengthFloor([...mid, ...mixed]);
  assert.deepEqual(report.map(({ nodeId, pass }) => [nodeId, pass]), [["mid", false], ["mixed", true]]);
  assert.deepEqual(report.find(({ nodeId }) => nodeId === "mixed"), { nodeId: "mixed", count: 10, longest: 0.1, shortest: 0.1, pass: true });
  mixed[1] = node("mixed", 1, "Use the rule", ["Use the role", "Grant the role on the whole folder", "Grant the viewer role on the bucket here"]);
  assert.equal(nodeKeyLengthFloor(mixed)[0].pass, false, "a tie with the shortest distractor does not count as strictly shortest");
});

for (const name of ratchetFiles) {
  const spec = JSON.parse(await readFile(path.join(RATCHET_DIR, name), "utf8"));
  const bankId = spec.bankId ?? name.replace(/\.json$/u, "");
  const units = Array.isArray(spec) ? spec : spec.units;
  const rules = Array.isArray(spec) ? [] : spec.rules ?? [];
  const nodeRules = Array.isArray(spec) ? [] : spec.nodeRules ?? [];
  const bank = await loadBank(bankId);
  const indexes = buildIndexes(bank);
  const templateIndex = buildTemplateIndex(bank);
  const motifIndex = buildMotifIndex(bank);
  const stemIndex = buildStemCueIndex(bank);

  test(`${bankId}: ratchet file is well formed and units exist`, () => {
    assert.equal(bankId, name.replace(/\.json$/u, ""), "file name equals bankId");
    assert.ok(Array.isArray(units), "units is a list (it may be empty while the bank has no finished unit)");
    assert.equal(new Set(units).size, units.length, "no duplicate units");
    assert.ok(rules.every((rule) => EXTRA_RULES.includes(rule)), `unknown rule in ${rules.join(", ")}`);
    assert.ok(Object.keys(spec.ruleUnits ?? {}).every((rule) => rules.includes(rule)), "ruleUnits names only listed rules");
    assert.ok(Array.isArray(nodeRules) && nodeRules.every((rule) => NODE_RULES.includes(rule)), `unknown node rule in ${nodeRules}`);
    for (const unit of units) {
      assert.ok(bank.some((question) => question.mentalUnitId === unit || question.mentalUnitId.startsWith(`${unit}-`)), `${unit}: no questions found in ${bankId}`);
    }
  });

  if (nodeRules.includes("node_key_length_floor")) {
    for (const { nodeId, count, longest, shortest, pass } of nodeKeyLengthFloor(bank)) {
      test(`${bankId} node ${nodeId}: key is strictly longest and strictly shortest in >= 10% of questions`, () => {
        assert.ok(pass, `${nodeId} (n=${count}): key strictly longest in ${(longest * 100).toFixed(1)}%, strictly shortest in ${(shortest * 100).toFixed(1)}% (floor 10% each)`);
      });
    }
  }

  for (const unit of units) {
    const unitQuestions = bank.filter((question) => question.mentalUnitId === unit || question.mentalUnitId.startsWith(`${unit}-`));
    test(`${bankId} ${unit}: key length distribution`, () => {
      const singles = unitQuestions.filter(isSingle);
      assert.ok(singles.length > 0, `${unit}: has single-choice questions`);
      const { longest, shortest } = keyShares(singles);
      assert.ok(longest <= LIMITS.keyLongestShare, `${unit}: key is the longest option in ${(longest * 100).toFixed(0)}% of questions (limit 30%)`);
      assert.ok(shortest <= LIMITS.keyShortestShare, `${unit}: key is the shortest option in ${(shortest * 100).toFixed(0)}% of questions (limit 40%)`);
    });
    test(`${bankId} ${unit}: no authoring cue in any question`, () => {
      const failures = [];
      for (const question of unitQuestions.filter(isSingle)) {
        const defects = [...questionDefects(question, indexes), ...extraDefects(question, rulesForUnit(spec, unit), templateIndex, motifIndex, stemIndex)];
        if (defects.length) failures.push(`${question.questionId}: ${defects.join(", ")}`);
      }
      assert.deepEqual(failures, [], `${unit}: ${failures.length} question(s) with cues`);
    });
  }
}
