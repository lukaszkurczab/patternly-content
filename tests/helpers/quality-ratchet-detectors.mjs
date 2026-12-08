// Shared detectors for the quality ratchet (tests/quality-ratchet.test.mjs) and the CLI
// scripts/content-audit/cert-quality/ratchet-scan.mjs. Ported from fl.py / flags.py.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const LIMITS = { keyLongestShare: 0.3, keyShortestShare: 0.4, nearRatioHigh: 1.3, nearRatioLow: 0.75, stockQuestions: 5, repeatedQuestions: 3, minFeedbackWords: 8 };
// Absolute and hedge words that must not appear in distractors only (single words and "is not").
const CUE_WORDS = /\b(always|never|only|any|every|none|entirely|completely|impossible|guarantee[sd]?|cannot|neither|alone|mandatory|exclusively|is not|are not)\b/giu;

const norm = (text) => text.trim().toLowerCase().replace(/\s+/gu, " ").replace(/\.+$/u, "");
const terminal = (text) => (/[.?!;]$/u.test(text.trim()) ? text.trim().slice(-1) : "");
const words = (text) => text.trim().split(/\s+/u).filter(Boolean);
const cueSet = (text) => new Set([...text.matchAll(CUE_WORDS)].map((match) => match[0].toLowerCase()));

async function listJson(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listJson(full)));
    else if (entry.name.endsWith(".json")) out.push(full);
  }
  return out.sort();
}

export async function loadBank(bankId) {
  const questions = [];
  for (const file of await listJson(path.join(ROOT, "content", bankId))) {
    const data = JSON.parse(await readFile(file, "utf8"));
    if (Array.isArray(data)) questions.push(...data);
  }
  return questions;
}

export const isSingle = (question) => question.interaction?.type === "choice_single";
function split(question) {
  const options = question.interaction.options;
  const key = options.find((option) => option.optionId === question.answer.optionId);
  return { options, key, wrong: options.filter((option) => option !== key) };
}

/** Bank-wide indexes: exact repeated distractors and 5-word stock phrases. */
export function buildIndexes(questions) {
  const exact = new Map();
  const stock = new Map();
  for (const question of questions.filter(isSingle)) {
    const { wrong } = split(question);
    for (const option of wrong) {
      const exactKey = norm(option.text);
      const stockKey = words(norm(option.text)).slice(0, 5).join(" ");
      if (!exact.has(exactKey)) exact.set(exactKey, new Set());
      exact.get(exactKey).add(question.questionId);
      if (words(stockKey).length >= 5) {
        if (!stock.has(stockKey)) stock.set(stockKey, new Set());
        stock.get(stockKey).add(question.questionId);
      }
    }
  }
  return { exact, stock };
}

// Bare Google Cloud product name (e.g. "Cloud Run services", "A GKE Standard cluster"): <= 4 words, no final punctuation,
// names a product, and every other word is capitalised (part of the name) or a product-shape noun. A repeated distractor of
// this form is not a defect when the key has the same form ("which product?" questions reuse product names by design).
// Keep in step with bare_product in scripts/content-audit/cert-quality/fl.py.
const GCP_PRODUCT = /\b(Cloud|Compute Engine|App Engine|GKE|Google Kubernetes Engine|Kubernetes Engine|BigQuery|Spanner|Firestore|Bigtable|Pub\/Sub|Dataflow|Dataproc|Memorystore|Filestore|AlloyDB|Artifact Registry|Batch|Vertex AI|Eventarc|Workflows|Persistent Disk|Hyperdisk|Local SSD|Secret Manager|Agent Platform|Agent Runtime)\b/u;
const SHAPE_WORDS = new Set("a an service services job jobs function functions cluster clusters pool pools group groups instance instances task tasks node nodes worker standard flexible mode".split(" "));
const NOT_NAME = new Set("use deploy create run migrate enable configure set add grant move store keep put choose select build".split(" "));
export function isBareProductName(text) {
  const trimmed = text.trim();
  const list = words(trimmed);
  if (list.length < 1 || list.length > 4 || /[.?!;:,]$/u.test(trimmed) || !GCP_PRODUCT.test(trimmed) || NOT_NAME.has(list[0].toLowerCase())) return false;
  return list.every((word) => /^[A-Z0-9]/u.test(word) || SHAPE_WORDS.has(word.toLowerCase()));
}

/** Per-question defects; the ids are shared with fl.py where a detector exists there. */
export function questionDefects(question, indexes) {
  const defects = [];
  const { options, key, wrong } = split(question);
  const keyLength = key.text.length;
  const nearest = wrong.reduce((best, option) => (Math.abs(option.text.length - keyLength) < Math.abs(best.text.length - keyLength) ? option : best));
  if (keyLength >= LIMITS.nearRatioHigh * nearest.text.length) defects.push("len_long");
  if (keyLength <= LIMITS.nearRatioLow * nearest.text.length) defects.push("len_short");
  if (wrong.some((option) => terminal(option.text) !== terminal(key.text))) defects.push("punct_mismatch");
  const keyCues = cueSet(key.text);
  if (wrong.some((option) => [...cueSet(option.text)].some((cue) => !keyCues.has(cue)))) defects.push("cue_word_only_in_distractors");
  const prefixes = wrong.map((option) => words(norm(option.text)).slice(0, 3).join(" "));
  if (new Set(prefixes).size < prefixes.length) defects.push("shared_prefix");
  const productQuestion = isBareProductName(key.text);
  if (wrong.some((option) => (indexes.exact.get(norm(option.text))?.size ?? 0) >= LIMITS.repeatedQuestions && !(productQuestion && isBareProductName(option.text)))) defects.push("repeated_distractor");
  if (wrong.some((option) => (indexes.stock.get(words(norm(option.text)).slice(0, 5).join(" "))?.size ?? 0) > LIMITS.stockQuestions)) defects.push("stock_phrase");
  if (new Set(options.map((option) => norm(option.text))).size < options.length) defects.push("duplicate_options");
  const messages = new Map((question.feedback?.messages ?? []).map((message) => [message.targetId, message.text]));
  for (const option of wrong) {
    if (words(messages.get(option.optionId) ?? "").length < LIMITS.minFeedbackWords) defects.push(`short_feedback:${option.optionId}`);
  }
  return defects;
}

// Opt-in rules (listed in a ratchet file as "rules": [...]) added after the second AI-901 sample (2026-12-05).
export const EXTRA_RULES = ["shared_opening", "feedback_mismatch", "stock_distractor", "short_reason", "cue_words_extended", "distractor_template", "caricature_phrase", "self_refuting_phrase", "sequence_cue", "padding_tail", "repeated_motif", "feedback_drift", "exam_meta", "distractor_motif", "failure_marker", "grammar_form_cue", "rationale_tail_cue", "repeated_key_motif", "key_only_term", "stem_phrase_key_only", "self_contradiction"];
const ARTICLES = new Set(["a", "an", "the"]);
const firstWord = (text) => (words(text.toLowerCase())[0] ?? "").replace(/[^a-z0-9]/gu, "");
// Narrow groups of sibling nouns (the modality groups of flags.py were too noisy): "receipt" option, "invoice" message.
const CONTRAST = ["receipt receipts invoice invoices contract contracts passport passports", "metadata color colour"].map((group) => new Set(group.split(" ")));
const STOCK = /\b(temperature|max(imum)? tokens?|top[- ]p|deployment name)\b/giu;
const CUE_EXTENDED = /\b(must|nor|regardless|required to|free of charge|either)\b/giu;
const tokens = (text = "") => new Set(text.toLowerCase().match(/[a-z]+/gu) ?? []);
const intersect = (left, right) => [...left].filter((item) => right.has(item));

// Rules added after the third AI-901 sample (2026-12-05): caricature distractors a candidate rejects without topic knowledge.
// caricature_phrase: a distractor proposes hiding, deleting or faking something, or a nonsense mechanism (unless the stem or key uses the same phrase).
export const CARICATURE = [
  /\b(quietly|secretly)\b/iu,
  /\bwithout telling\b/iu,
  /\bno longer (shown|visible|seen|reported|noticed)\b/iu,
  /\btime zones?\b/iu,
  /\b(sounds?|feels?) (more )?(human|like an? (expert|person))\b/iu,
  /\b(for (a )?backup|backed up)\b/iu,
  /\b(after|until|once) (the |a )?(customers?|users?|patients?|applicants?|employees?) (complain|report)/iu,
  /\b(rates?|grades?|scores?) (itself|its own|their own)\b|\bwhich (answer|reply|one) it prefers\b/iu,
  /\b(hide|hides|hiding|delete|deletes|deleting)\b[^.;]*\bso (that )?/iu,
  /\b(invent|invents|fabricate|fabricates|pretend|pretends)\b/iu,
  /\bto reduce (noise|clutter)\b/iu,
];
// distractor_template: the same template is a distractor in >= 3 questions of the bank. A template is either a family of
// paraphrases (below; a question is exempt when its stem or key matches the family's context) or any 4 content words in a
// row that never occur in a key or stem of the bank (a product or resource name counts as one word, see collapseTerms).
export const TEMPLATE_FAMILIES = [
  ["image_generation", /\b(image[- ]generation|generat\w* (an |new )?(images?|pictures?)|redraws?|redrawing|draws? (a |new )?(pictures?|images?))\b/iu, /\b(image|picture|photo|draw|visual|illustrat)/iu],
  ["hide", /\b(hide|hides|hiding)\b/iu, /\bhid(e|es|ing|den)\b/iu],
  // more_tools_backup: a data-protection context (restore, recovery, snapshots, vaults, failover, replication, retention) exempts it,
  // since Azure Backup is then a same-category distractor (AZ-104 round 9).
  ["more_tools_backup", /\b(backup|backed up|more (tools|services))\b/iu, /\b(backup|more tools|restor\w*|recover\w*|snapshots?|vaults?|disaster|failover|fail over|replicat\w*|retention|soft[- ]delet\w*|deletion|rollback|roll back)\b/iu],
  ["complaints", /\bcomplain/iu, /\bcomplain/iu],
  ["boolean_field", /\bboolean\b/iu, /\bboolean\b/iu],
  ["self_rating", /\b(rates?|grades?|scores?|judges?) (itself|its own|their own)\b|\bwhich (answer|reply|one) it prefers\b/iu, /\bself[- ]/iu],
];
const STOP = new Set("a an the of to for and or in on at by with from is are be it its this that so as into each their them they can was were will would should than then your you any all not no".split(" "));
// Product and resource names count as one word, and a possessive 's is dropped, so a 4-gram is a repeated idea and not a
// repeated name (the bare-product exception of repeated_distractor, applied to templates). Keep in step with TERM_NAMES in fl.py.
// Azure names (AZ-104 round 9, 2026-12-05): products, built-in role names, IPv4 literals and `az` command paths also count as one word.
const TERM_NAMES = new RegExp(String.raw`\b(compute engine|app engine|cloud (storage|run|sql|dns|nat|router|logging|monitoring|build|functions|armor|interconnect|vpn|shell|scheduler|tasks|cdn|kms|deploy)|google kubernetes engine|kubernetes engine|artifact registry|secret manager|resource manager|vertex ai|pub/sub|(managed|unmanaged) instance groups?|instance templates?|service accounts?|service agents?|(proxy |passthrough )?(network|application) load balancers?|load balancers?|horizontal pod autoscaler|vertical pod autoscaler|cluster autoscaler|node pools?|workload identity( federation)?( pools?)?|identity providers?|control plane|release channels?|(liveness|readiness|startup) probes?|boot disks?|persistent disks?|machine types?|external ip( address(es)?)?|internal ip( address(es)?)?|iam (policy|policies|roles?)|lifecycle rules?|firewall rules?|backend services?|health checks?|dns records?|api quotas?|display names?|access keys?|vpc networks?|subnets?|container images?|storage class(es)?|buckets?|azure (monitor agent|resource graph( explorer)?|backup|site recovery|monitor|files|file sync|policy|bastion|key vault|front door|firewall|load balancer)|data collection rules?|activity[- ]logs?|log analytics( workspaces?)?|(recovery services|backup) vaults?|(vnet|nsg) flow logs?|ip flow verify|next hop|private link services?|private endpoints?|service endpoints?|user delegation (sas( tokens?)?|keys?)|general[- ]purpose v[12]( accounts?)?|change feed|entra id|managed identit(y|ies)|scale[- ](out|in) rules?|enforcement mode|storage (blob|queue|table) data (owner|contributor|reader)|storage file data smb share (elevated )?(contributor|reader)|storage account contributor|virtual machine contributor|user access administrator|\d{1,3}(\.\d{1,3}){3}(/\d{1,2})?|az( [a-z][a-z0-9-]*){1,5}?(?= --|\x60|[.,;]| (with|for|on|at|in|filtered|to|and|then|so|that|which|from|using)\b|$))\b`, "giu");
export const collapseTerms = (text) => text.replace(/['’]s\b/gu, " ").replace(TERM_NAMES, (match) => match.toLowerCase().replace(/\W+/gu, "_"));
const grams = (text, size = 4) => {
  const list = (collapseTerms(text).toLowerCase().match(/[a-z0-9_]+/gu) ?? []).filter((word) => !STOP.has(word));
  return new Set(list.slice(0, Math.max(0, list.length - size + 1)).map((_, index) => list.slice(index, index + size).join(" ")));
};

// Rules added after the first AZ-104 sample of 300 (2026-12-05).
// self_refuting_phrase: a distractor announces its own flaw ("without checking", "assume", "and hope", "ignore", "by hand").
export const SELF_REFUTING = [
  /\bwithout (first )?(checking|reading|looking|reviewing|inventorying|considering|testing|verifying|confirming|validating|investigating|understanding|asking)\b/iu,
  /\bassum(e|es|ing)\b/iu,
  /\b(and|then) hope\b|\bhoping\b|\bhope (that|it|the)\b/iu,
  /\bignor(e|es|ing)\b/iu,
  /\bby hand\b/iu,
  /\bnobody (watches|reads|checks|monitors|looks)\b/iu,
  /\b(and|then) (expect|trust) (it|that|the)\b/iu,
  /\bjust in case\b|\bto be safe\b|\bwhatever (it|the|its)\b/iu,
];
// sequence_cue: in a stem about order or sequence, the key has more steps than every distractor, or it alone ends with "then verify".
// Also any "<noun> order" stem ("rollout order", "configuration order"), but not "in order to".
const SEQUENCE_STEM = /\b(sequence|order(ed)? of|in which order|what order|correct order|steps?)\b|\border\b(?!\s+to\b)/iu;
const VERIFY_TAIL = /\b(then|and|before|after) (verify|validate|confirm|test|monitor|check|review)\w*\b[^,;]*\.?$/iu;
export const stepCount = (text) => text.split(/[,;]\s*|\s+then\s+|\s+and then\s+/u).filter((part) => part.trim()).length;
// padding_tail: a clause glued on to even out option lengths. Explicit list of the tails found in the AZ-104 bank (round 4);
// natural endings ("...afterwards.", "...at once.", "...later on.") are not flagged (coordinator decision 2026-12-05).
export const PADDING_TAILS = [
  /\b(and )?(then )?move on to the next (change|item|task|ticket)( in the backlog)?\b/iu,
  /\bnext change in the backlog\b/iu,
  /\b(after|following) a nightly check\b/iu,
  /\b(and )?check the result in the activity log afterwards\b/iu,
  /\b(and )?review the last successful run before changing anything else\b/iu,
  /\bfor future image builds\b/iu,
  /\band (then )?(wait and see|see what happens)\b/iu,
];
// self_contradiction (fifth AZ-104 sample, 2026-12-05): a distractor holds a pair of opposite words that cancel each other
// ("permanently delete ... restore", "ReadOnly ... allows updates", "CanNotDelete ... changes are blocked", "disabled ... as registered").
// Anyone who knows general IT rejects it from the wording alone. A stem with the same phrase exempts the question.
export const SELF_CONTRADICTION = [
  /\bpermanently delet\w*\b[^.;]*\b(restor|recover|undelet)\w*/iu,
  /\bread-?only\b[^.;]*\b(permit|allow|let)s?( \w+){0,2} (updat|chang|writ|modif|delet|edit)\w*/iu,
  /\bread-?only\b[^.;]*\b(updat|chang|writ|modif|edit)\w* (stay|remain)s? (allowed|possible|open)\b/iu,
  /\bcannotdelete\b[^.;]*\b(permit|allow)s?( \w+){0,2} delet\w*/iu,
  /\bcannotdelete\b[^.;]*\b(chang|updat|modif)\w* (are|is) blocked\b/iu,
  /\bdisabled\b[^.;]*\bas (registered|enabled|active|usable)\b/iu,
  /\bdelet\w*\b[^.;]*\bkeeps? (it |them |the \w+ )?active\b/iu,
  /\bpublic (ip|address)\b[^.;]*\bas the private (ip|address)\b|\bprivate (ip|address)\b[^.;]*\bas the public (ip|address)\b/iu,
  /\bowner\b[^.;]*\bread-?only\b/iu,
  /\b(single|one)\b[^.;]*\bcounted twice\b/iu,
  /\bdeny (effect|assignment|rule)s?\b[^.;]*\b(that|which) (allow|permit)s?\b/iu,
];
// repeated_motif: stock AZ-104 distractor ideas (resize, move to another resource group, redeploy, backup redundancy or policy frequency)
// used where the stem and key are not about them.
export const MOTIFS = [
  ["resize", /\bresiz(e|es|ed|ing)\b|\blarger (vm )?size\b|\bbigger (vm )?size\b/iu, /\b(resiz|size|sku|vcpu)/iu],
  ["move_rg", /\bmov(e|es|ing) (it|them|the [\w -]{1,40}?) (in)?to (another|a new|a different|a separate) resource group\b/iu, /\b(move|moving|moved)\b/iu],
  ["redeploy", /\bredeploy(s|ing|ed)?\b/iu, /\bredeploy/iu],
  ["backup_redundancy", /\b(LRS|GRS|ZRS|vault redundancy|storage redundancy)\b/iu, /\b(LRS|GRS|ZRS|redundan|cross[- ]region restore|secondary region)/iu],
  ["policy_frequency", /\b(backup|policy) (frequency|schedule)\b|\b(daily|weekly|hourly) (backup )?polic(y|ies)\b/iu, /\b(frequen|schedul|daily|weekly|hourly|retention|RPO)/iu],
];

/** Bank-wide template index for distractor_template: template id -> set of question ids that use it as a distractor. */
export function buildTemplateIndex(questions) {
  const seen = new Set();
  const used = new Map();
  const add = (id, questionId) => {
    if (!used.has(id)) used.set(id, new Set());
    used.get(id).add(questionId);
  };
  for (const question of questions.filter(isSingle)) {
    const { key, wrong } = split(question);
    for (const gram of [...grams(question.prompt ?? ""), ...grams(key.text)]) seen.add(gram);
    const context = `${question.prompt ?? ""} ${key.text}`;
    for (const option of wrong) {
      for (const gram of grams(option.text)) add(`gram:${gram}`, question.questionId);
      for (const [name, pattern, exempt] of TEMPLATE_FAMILIES) if (pattern.test(option.text) && !exempt.test(context)) add(`family:${name}`, question.questionId);
    }
  }
  for (const id of [...used.keys()]) if (id.startsWith("gram:") && seen.has(id.slice(5))) used.delete(id);
  return used;
}

/** Template ids that the question's distractors share with >= 3 questions of the bank. */
export function templateHits(question, templateIndex) {
  const { key, wrong } = split(question);
  const context = `${question.prompt ?? ""} ${key.text}`;
  const ids = new Set();
  for (const option of wrong) {
    for (const gram of grams(option.text)) ids.add(`gram:${gram}`);
    for (const [name, pattern, exempt] of TEMPLATE_FAMILIES) if (pattern.test(option.text) && !exempt.test(context)) ids.add(`family:${name}`);
  }
  return [...ids].filter((id) => (templateIndex.get(id)?.size ?? 0) >= LIMITS.repeatedQuestions);
}

// Rules added after the fourth AI-901 sample (2026-12-05).
// feedback_drift: a wrong-option message shares no content word (4-letter stem) with its own option and brings in at least
// FEEDBACK_DRIFT_MIN stems that occur nowhere in the prompt, the reason or any option: the option was replaced but its message was not.
const FEEDBACK_DRIFT_MIN = 7;
const DRIFT_STOP = new Set("a an the of to for and or in on at by with from is are be it its this that so as into each their them they can was were will would should than then your you any all not no only one use uses using used before after without more less just when which what who how does do since because let until next add also".split(" "));
const stems4 = (text = "") => new Set((text.toLowerCase().match(/[a-z]+/gu) ?? []).filter((word) => word.length > 2 && !DRIFT_STOP.has(word)).map((word) => word.slice(0, 4)));
// exam_meta: an explanation field talks about the exam instead of the topic ("The exam focuses on...", "Expect questions...").
export const EXAM_META = /\b(the exam|expect questions|on the (exam|test)|exam (focuses|tests|asks|expects|covers))\b/iu;
const explanationTexts = (question) => {
  const feedback = question.feedback ?? {};
  return [feedback.reason ?? "", ...Object.values(feedback.details ?? {}).filter((value) => typeof value === "string"), ...(feedback.messages ?? []).map((message) => message.text)];
};
// distractor_motif: the same misconception motif is a distractor in >= 3 questions of one unit (a question is exempt when its stem or
// key matches the motif). Motifs found in the AI-901 N01 template families (vendor hand-off, aggregate metric, dropping group data,
// equalizing counts, waiting for reports, one-time setup, retry, most-common default) plus bank-wide fillers.
export const DISTRACTOR_MOTIFS = [
  ["vendor_handoff", /\b(vendor|provider|manufacturer|supplier)s?\b/iu],
  ["aggregate_metric", /\b(aggregate|overall|combined|global|single|one|whole-population|average)\b[\w\s-]{0,25}\b(accuracy|score|rate|metric|precision|recall|average)\b/iu],
  ["drop_group_data", /\b(remove|removes|drop|omit|delete|exclude|stop recording|avoid collecting)\b[\w\s-]{0,30}\b(field|fields|labels?|groups?|cohorts?|dialect|language|pathway|demographic)/iu],
  ["equalize_counts", /\b(same|equal|identical|matching|match)\b[\w\s-]{0,20}\b(counts?|number|quota|rates?|flags|decisions|wording|predictions|approval)\b|\bforce\b[\w\s-]{0,30}\b(match|identical|equal)/iu],
  ["wait_for_reports", /\b(wait|waits|waiting)\b|\bcomplain|\buntil (users|customers)\b/iu],
  ["one_time_setup", /\b(one-time|configured? \w+ once|set up once|single acceptance|annual|initial configuration)\b/iu],
  ["retry_repeat", /\b(retry|retries|retrying|re-?run|rerunning|repeat(edly)?)\b/iu],
  ["most_common_default", /\bmost (common|frequent|likely)\b|\bdefault (value|category|status)/iu],
  ["disclaimer", /\bdisclaimer|\bcaveat\b/iu],
  ["fine_tune", /\bfine-?tun/iu],
  ["larger_model", /\b(larger|bigger|largest) model/iu],
  ["threshold_shift", /\b(raise|lower|move|change|increase)\b[\w\s-]{0,20}\bthreshold/iu],
  ["retrain", /\bretrain/iu],
];
// distractor_motif matches option text, never optionId: AI-901 N01 option ids still carry names of replaced options
// (e.g. b02_19_overall_accuracy is now the precision option), so id suffixes are not evidence of a motif.
const motifsOf = (question) => {
  const { key, wrong } = split(question);
  const context = `${question.prompt ?? ""} ${key.text}`;
  return DISTRACTOR_MOTIFS.filter(([, pattern]) => wrong.some((option) => pattern.test(option.text)) && !pattern.test(context)).map(([name]) => name);
};

/** Unit motif index for distractor_motif: "<unit> <motif>" -> set of question ids that use the motif as a distractor. */
export function buildMotifIndex(questions) {
  const index = new Map();
  for (const question of questions.filter(isSingle)) {
    for (const motif of motifsOf(question)) {
      const id = `${question.mentalUnitId} ${motif}`;
      if (!index.has(id)) index.set(id, new Set());
      index.get(id).add(question.questionId);
    }
  }
  for (const [questionId, members] of buildKeyMotifIndex(questions)) index.set(`key-motif ${questionId}`, members);
  for (const [questionId, terms] of buildKeyOnlyTermIndex(questions)) index.set(`key-only ${questionId}`, terms);
  return index;
}

// key_only_term (ninth AI-901 sample of 300, 2026-12-05): a content word that is in the key of >= KEY_ONLY_TERM_QUESTIONS questions
// of one unit and in none of their distractors. "owner" was in the key of all 12 questions of an accountability unit and in no
// distractor, so "pick the option that names an owner" answered the unit without reading. Words are compared as stems (letters
// and digits, stop words and words under 4 letters dropped, first 6 letters). Each question of such a group is flagged with the
// stems that put it there. Keep in step with key_only_term_index in scripts/content-audit/cert-quality/fl.py.
export const KEY_ONLY_TERM_QUESTIONS = 4;
const KEY_STOP = new Set("a an the of to for and or in on at by with from is are be it its this that so as into each their them they can which then".split(" "));
const TERM_STOP = new Set([...KEY_STOP, ..."not no only when what how who than more less also such use uses used using make makes after before about other while just one two any all both same does do has have was were will would should could may might must your you our we".split(" ")]);
export const termStems = (text = "") => new Set((text.toLowerCase().match(/[a-z0-9]+/gu) ?? []).filter((word) => word.length >= 4 && !TERM_STOP.has(word)).map((word) => word.slice(0, 6)));
// Bank level (eleventh AI-901 sample, 2026-12-05): a word can also cue the key across units. "representative" was in 9 keys of
// the bank and 0 distractors, "only" in 20 keys and 1 distractor. A stem in the key of >= KEY_ONLY_BANK_QUESTIONS questions of the
// bank, and in distractors of at most KEY_ONLY_BANK_RATIO of that count, flags each question whose distractors lack it. "only" is
// a stop word for the unit rule but counts here ("send only the fields..." was a key-side cue).
export const KEY_ONLY_BANK_QUESTIONS = 6;
export const KEY_ONLY_BANK_RATIO = 1 / 5;
const BANK_TERM_STOP = new Set([...TERM_STOP].filter((word) => word !== "only"));
export const bankTermStems = (text = "") => new Set((text.toLowerCase().match(/[a-z0-9]+/gu) ?? []).filter((word) => word.length >= 4 && !BANK_TERM_STOP.has(word)).map((word) => word.slice(0, 6)));
/** stem -> { inKeys, inDistractors, keyOnly } over the single-choice questions of a bank, for the bank-level key_only_term rule. */
export function bankKeyTermCounts(questions) {
  const counts = new Map();
  const entry = (stem) => counts.get(stem) ?? counts.set(stem, { inKeys: new Set(), inDistractors: new Set(), keyOnly: new Set() }).get(stem);
  for (const question of questions.filter(isSingle)) {
    const { key, wrong } = split(question);
    const inDistractors = new Set(wrong.flatMap((option) => [...bankTermStems(option.text)]));
    for (const stem of inDistractors) entry(stem).inDistractors.add(question.questionId);
    for (const stem of bankTermStems(key.text)) {
      entry(stem).inKeys.add(question.questionId);
      if (!inDistractors.has(stem)) entry(stem).keyOnly.add(question.questionId);
    }
  }
  return counts;
}
/** questionId -> set of stems that are key-only in >= KEY_ONLY_TERM_QUESTIONS questions of its unit, or key-side across the bank. */
export function buildKeyOnlyTermIndex(questions) {
  const byUnitStem = new Map();
  for (const question of questions.filter(isSingle)) {
    const { key, wrong } = split(question);
    const inDistractors = new Set(wrong.flatMap((option) => [...termStems(option.text)]));
    for (const stem of termStems(key.text)) {
      if (inDistractors.has(stem)) continue;
      const id = `${question.mentalUnitId} ${stem}`;
      if (!byUnitStem.has(id)) byUnitStem.set(id, new Set());
      byUnitStem.get(id).add(question.questionId);
    }
  }
  const index = new Map();
  for (const [id, members] of byUnitStem) {
    if (members.size < KEY_ONLY_TERM_QUESTIONS) continue;
    const stem = id.slice(id.lastIndexOf(" ") + 1);
    for (const questionId of members) {
      if (!index.has(questionId)) index.set(questionId, new Set());
      index.get(questionId).add(stem);
    }
  }
  for (const [stem, { inKeys, inDistractors, keyOnly }] of bankKeyTermCounts(questions)) {
    if (inKeys.size < KEY_ONLY_BANK_QUESTIONS || inDistractors.size > inKeys.size * KEY_ONLY_BANK_RATIO) continue;
    for (const questionId of keyOnly) {
      if (!index.has(questionId)) index.set(questionId, new Set());
      index.get(questionId).add(stem);
    }
  }
  return index;
}

// repeated_key_motif (eighth AI-901 sample of 300, 2026-12-05): the same or nearly the same key text in >= 3 questions of the bank.
// "Endpoint, deployment name, and credential" was the key of 6 questions and "playground before code" of 7, so after the first one
// every next question was answered by the pattern. Keys are compared as content-word stems (stop words dropped, first 6 letters,
// so "transcription" and "translation" stay apart); two keys are similar when their stem sets (Jaccard) or stem sequences
// (longest common subsequence ratio) overlap by >= KEY_MOTIF_SIMILARITY. Similar keys are linked into groups, and every question of a
// group with >= 3 questions is flagged. Keep in step with key_motif_index in scripts/content-audit/cert-quality/fl.py.
export const KEY_MOTIF_SIMILARITY = 0.6;
export const keyStems = (text = "") => (text.toLowerCase().match(/[a-z0-9]+/gu) ?? []).filter((word) => !KEY_STOP.has(word)).map((word) => word.slice(0, 6));
function lcsLength(a, b) {
  let previous = new Array(b.length + 1).fill(0);
  for (const x of a) {
    const current = [0];
    for (let j = 0; j < b.length; j += 1) current.push(x === b[j] ? previous[j] + 1 : Math.max(previous[j + 1], current[j]));
    previous = current;
  }
  return previous[b.length];
}
function stemSimilarity(a, b) {
  if (a.length < 2 || b.length < 2) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  const shared = [...setA].filter((stem) => setB.has(stem)).length;
  return Math.max(shared / new Set([...a, ...b]).size, (2 * lcsLength(a, b)) / (a.length + b.length));
}
/** Similarity of two key texts in [0, 1]; keys with fewer than two content words are never similar. */
export const keySimilarity = (textA, textB) => stemSimilarity(keyStems(textA), keyStems(textB));
/** questionId -> set of question ids in its group of similar keys (only groups of >= 3 questions). */
export function buildKeyMotifIndex(questions) {
  const singles = questions.filter(isSingle);
  const keys = singles.map((question) => split(question).key.text);
  const parent = singles.map((_, index) => index);
  const find = (index) => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  // Only keys that share a stem can reach the threshold, so candidate pairs come from an inverted index of stems.
  const stems = keys.map((text) => keyStems(text));
  const byStem = new Map();
  stems.forEach((list, index) => {
    for (const stem of new Set(list)) {
      if (!byStem.has(stem)) byStem.set(stem, []);
      byStem.get(stem).push(index);
    }
  });
  stems.forEach((list, i) => {
    const candidates = new Set();
    for (const stem of new Set(list)) for (const j of byStem.get(stem)) if (j > i) candidates.add(j);
    for (const j of candidates) if (stemSimilarity(list, stems[j]) >= KEY_MOTIF_SIMILARITY) parent[find(i)] = find(j);
  });
  const groups = new Map();
  singles.forEach((question, index) => {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, new Set());
    groups.get(root).add(question.questionId);
  });
  const index = new Map();
  for (const members of groups.values()) if (members.size >= LIMITS.repeatedQuestions) for (const questionId of members) index.set(questionId, members);
  return index;
}

// failure_marker (fifth AI-901 sample of 300, 2026-12-05): >= 2 distractors carry a phrase that announces the option fails
// ("without review", "skip", "later", "no other controls", "full access", "and hope") or an absolute ("exact", "safely",
// "same"), while the key carries none. A marker that the stem itself uses does not count.
// Round 7 (sixth AI-901 sample, 2026-12-05): also "unreviewed", "unlabeled", "without a plan / other checks / individual labels",
// "as given" and "trust that". "...ask customers later" passed before because the second marked distractor said
// "without other checks", which the old "without (review|checking...)" form did not match.
export const FAILURE_MARKERS = /\bwithout (a |any |other |individual )?(review|reviewing|reviews|checks?|checking|comparing|testing|plans?|labels?|labeling)\b|\bunreviewed\b|\bunlabell?ed\b|\bas given\b|\btrust(s|ed|ing)? that\b|\bskip(s|ped|ping)?\b|\blater\b|\bafter launch\b|\bno other controls?\b|\bfull access\b|\bexact(ly)?\b|\bsafely\b|\bsame\b|\bignor(e|es|ed|ing)\b|\bassum(e|es|ed|ing)\b|\bby hand\b|\band hope\b/giu;
export const failureMarkers = (text = "") => new Set([...text.matchAll(FAILURE_MARKERS)].map((match) => match[0].toLowerCase()));
export function hasFailureMarkerCue(question) {
  const { key, wrong } = split(question);
  const stem = failureMarkers(question.prompt);
  if (failureMarkers(key.text).size) return false;
  return wrong.filter((option) => [...failureMarkers(option.text)].some((marker) => !stem.has(marker))).length >= 2;
}

// grammar_form_cue (sixth AI-901 sample, 2026-12-05): the key is the only noun phrase among options that open with an
// imperative verb, or the only imperative among noun phrases ("A retention policy that..." vs "Keep / Encrypt / Anonymize...").
// Words that are also nouns or adjectives ("Lower latency", "Batch transcription", "Flag low-confidence cases") are ambiguous
// unless a determiner follows; a question with an ambiguous opening is not judged.
const IMPERATIVES = new Set("use ask add keep compare switch send show run choose raise remove store treat rely read retry fine-tune pick increase let move tell check assign encrypt have retrain shorten write create put give set turn assume generate make delete convert wait transcribe define allow translate split regenerate evaluate describe repeat require disclose fill reject poll include restart redact rewrite deploy copy strip validate confirm resend re-run discard submit provide auto-approve classify train collect retrieve restrict place trim drop redeploy clarify mention offer disable infer upload say resize encode replace optimize ignore build stop combine insert improve analyze share start enable summarize monitor obfuscate anonymize sort leave refuse attach inspect load try find render recalibrate release reuse instruct restore attribute hold sharpen continue recommend withhold abstain decline auto-remove grant serve identify explain follow respond provision reevaluate obtain verify locate look decide protect approve rebuild extend simplify specify tokenize correct pause calibrate get prefer open configure do parse separate ship download decode rename bind publish hard-code wrap escalate avoid".split(" "));
const DUAL_USE = new Set("lower batch back test record log mask label cache report review search return answer match count display flag queue segment spot map fix track change update support limit name state list hash close estimate export post filter cut call ground trust route apply mark direct echo document process request plan schedule stream index link tag rate score group design scope target sample host access need".split(" "));
const DETERMINERS = new Set("the a an each every it them its their all this that these those only both your more fewer less one two any its".split(" "));
function optionForm(text) {
  const [first = "", second = ""] = words(text.toLowerCase()).map((word) => word.replace(/[^a-z0-9-]/gu, ""));
  if (IMPERATIVES.has(first)) return "verb";
  if (DUAL_USE.has(first)) return DETERMINERS.has(second) ? "verb" : "ambiguous";
  return "noun";
}
export function hasGrammarFormCue(question) {
  const { key, wrong } = split(question);
  const forms = wrong.map((option) => optionForm(option.text));
  const keyForm = optionForm(key.text);
  if (keyForm === "ambiguous" || forms.includes("ambiguous")) return false;
  return forms.every((form) => form === forms[0]) && keyForm !== forms[0];
}

// rationale_tail_cue (seventh AI-901 sample, 2026-12-05): >= 2 distractors end with a justification tail
// (", since / while / because / as / so that ...") and the key has none, or only the key has one. A key that carries its own
// second clause (";", ", which / but / so / then / not / with ...", "unless", a "Yes, / No," answer) is not a bare phrase, so it
// is not judged in the first direction. ", as" counts only when a verb follows within four words ("as the user requested",
// not "as field values").
export const RATIONALE_TAIL = /,\s+(?:since|while|because|so that|as(?=(?:\s+[\w'-]+){0,3}?\s+(?:is|are|was|were|has|have|uses?|needs?|requested|asked|does|do|can|will|keeps?|makes?)\b))\b/iu;
const KEY_CLAUSE = /;|,\s+(?:which|who|so|but|then|unless|not|with|without|combined|possibly|judged|about|plus|a|an)\b|\bunless\b|^(?:yes|no)\b[,.]/iu;
export function hasRationaleTailCue(question) {
  const { key, wrong } = split(question);
  const tails = wrong.filter((option) => RATIONALE_TAIL.test(option.text)).length;
  if (RATIONALE_TAIL.test(key.text)) return tails === 0;
  return tails >= 2 && !KEY_CLAUSE.test(key.text);
}

// stem_phrase_key_only (third AZ-104 sample, 2026-12-05): a rare word of the stem appears in the key and in no distractor,
// so the key can be found by matching wording instead of knowledge ("single-zone database" -> "single-zone dependency").
// Words are lower-cased whole tokens of >= 4 letters (hyphenated terms stay one token, backticks are ignored), minus a short
// stop list. "Rare" means the word occurs in at most STEM_CUE_SHARE of the bank's questions (prompt or options), and never in
// fewer than STEM_CUE_MIN; common domain words ("storage", "subnet") therefore do not count. Boundary or difference stems name
// the compared concepts on purpose and are skipped.
// Manual rule that goes with it (AZ-104 round 6, not a detector): in "Which CLI command ..." questions a distractor is a real
// command of a neighbouring family with parameters it really has; it never attributes to a command an effect or a parameter
// that the command does not have ("open-port ... runs the script", "slot swap --src-path"). Checked by reading, per question.
export const STEM_CUE_SHARE = 0.005;
export const STEM_CUE_MIN = 3;
const STEM_STOP = new Set("which what should their there these those about after before because between could would other while where within without using through being every that with this from into must need needs needed when does have been also only than then each same still used uses once more most".split(" "));
const BOUNDARY_STEM = /\b(boundary|difference|distinguish\w*)\b/iu;
export const stemCueTokens = (text = "") => new Set((text.toLowerCase().replace(/`/gu, "").match(/[a-z][a-z0-9-]*[a-z0-9]/gu) ?? []).filter((word) => word.length >= 4 && !STEM_STOP.has(word)));
/** Bank-wide document frequency of stemCueTokens over each question's prompt and options. */
export function buildStemCueIndex(questions) {
  const counts = new Map();
  for (const question of questions) {
    const seen = new Set([question.prompt, ...(question.interaction?.options ?? []).map((option) => option.text)].flatMap((text) => [...stemCueTokens(text)]));
    for (const word of seen) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return { counts, limit: Math.max(STEM_CUE_MIN, STEM_CUE_SHARE * questions.length) };
}
export function stemPhraseKeyOnly(question, stemIndex) {
  if (!stemIndex || BOUNDARY_STEM.test(question.prompt ?? "")) return [];
  const { key, wrong } = split(question);
  const inWrong = new Set(wrong.flatMap((option) => [...stemCueTokens(option.text)]));
  const keyWords = stemCueTokens(key.text);
  return [...stemCueTokens(question.prompt)].filter((word) => keyWords.has(word) && !inWrong.has(word) && (stemIndex.counts.get(word) ?? 0) <= stemIndex.limit);
}

/** Extra per-question defects for the rules a bank opts into (templateIndex is needed by distractor_template). */
export function extraDefects(question, rules = [], templateIndex = new Map(), motifIndex = new Map(), stemIndex = null) {
  const defects = [];
  const { key, wrong } = split(question);
  if (rules.includes("shared_opening")) {
    const openings = wrong.map((option) => firstWord(option.text));
    if (openings[0] && !ARTICLES.has(openings[0]) && openings.every((opening) => opening === openings[0]) && firstWord(key.text) !== openings[0]) defects.push("shared_opening");
  }
  if (rules.includes("feedback_mismatch")) {
    const prompt = tokens(question.prompt);
    for (const message of question.feedback?.messages ?? []) {
      const option = wrong.find((candidate) => candidate.optionId === message.targetId);
      if (!option) continue;
      const optionWords = tokens(option.text);
      const messageWords = tokens(message.text);
      for (const group of CONTRAST) {
        const inOption = intersect(optionWords, group);
        const inMessage = intersect(messageWords, group);
        if (inOption.length && inMessage.length && !inOption.some((word) => inMessage.includes(word)) && !inMessage.some((word) => prompt.has(word))) defects.push(`feedback_mismatch:${option.optionId}`);
      }
    }
  }
  // Questions that ask about parameters or settings may offer them as distractors.
  if (rules.includes("stock_distractor") && !/\b(parameters?|settings?)\b/iu.test(question.prompt ?? "")) {
    const context = `${question.prompt ?? ""} ${key.text}`.toLowerCase();
    if (wrong.some((option) => [...option.text.matchAll(STOCK)].some((match) => !context.includes(match[0].toLowerCase())))) defects.push("stock_distractor");
  }
  if (rules.includes("short_reason") && words(question.feedback?.reason ?? "").length <= 4) defects.push("short_reason");
  if (rules.includes("cue_words_extended")) {
    const keyCues = new Set([...key.text.matchAll(CUE_EXTENDED)].map((match) => match[0].toLowerCase()));
    if (wrong.some((option) => [...option.text.matchAll(CUE_EXTENDED)].some((match) => !keyCues.has(match[0].toLowerCase())))) defects.push("cue_word_only_in_distractors");
  }
  if (rules.includes("caricature_phrase")) {
    const context = `${question.prompt ?? ""} ${key.text}`;
    if (wrong.some((option) => CARICATURE.some((pattern) => pattern.test(option.text) && !pattern.test(context)))) defects.push("caricature_phrase");
  }
  if (rules.includes("distractor_template") && templateHits(question, templateIndex).length) defects.push("distractor_template");
  if (rules.includes("feedback_drift")) {
    const known = new Set([...stems4(question.prompt), ...stems4(question.feedback?.reason), ...question.interaction.options.flatMap((option) => [...stems4(option.text)])]);
    for (const message of question.feedback?.messages ?? []) {
      const option = wrong.find((candidate) => candidate.optionId === message.targetId);
      if (!option) continue;
      const messageStems = stems4(message.text);
      const optionStems = stems4(option.text);
      if ([...messageStems].some((stem) => optionStems.has(stem))) continue;
      if ([...messageStems].filter((stem) => !known.has(stem)).length >= FEEDBACK_DRIFT_MIN) defects.push(`feedback_drift:${option.optionId}`);
    }
  }
  if (rules.includes("exam_meta") && explanationTexts(question).some((text) => EXAM_META.test(text))) defects.push("exam_meta");
  if (rules.includes("distractor_motif") && motifsOf(question).some((motif) => (motifIndex.get(`${question.mentalUnitId} ${motif}`)?.size ?? 0) >= LIMITS.repeatedQuestions)) defects.push("distractor_motif");
  if (rules.includes("failure_marker") && hasFailureMarkerCue(question)) defects.push("failure_marker");
  if (rules.includes("grammar_form_cue") && hasGrammarFormCue(question)) defects.push("grammar_form_cue");
  if (rules.includes("rationale_tail_cue") && hasRationaleTailCue(question)) defects.push("rationale_tail_cue");
  if (rules.includes("repeated_key_motif") && (motifIndex.get(`key-motif ${question.questionId}`)?.size ?? 0) >= LIMITS.repeatedQuestions) defects.push("repeated_key_motif");
  if (rules.includes("key_only_term") && motifIndex.get(`key-only ${question.questionId}`)?.size) defects.push(`key_only_term:${[...motifIndex.get(`key-only ${question.questionId}`)].sort().join("+")}`);
  if (rules.includes("stem_phrase_key_only") && stemPhraseKeyOnly(question, stemIndex).length) defects.push("stem_phrase_key_only");
  if (rules.includes("self_refuting_phrase")) {
    const context = `${question.prompt ?? ""} ${key.text}`;
    if (wrong.some((option) => SELF_REFUTING.some((pattern) => pattern.test(option.text) && !pattern.test(context)))) defects.push("self_refuting_phrase");
  }
  if (rules.includes("self_contradiction")) {
    const prompt = question.prompt ?? "";
    if (wrong.some((option) => SELF_CONTRADICTION.some((pattern) => pattern.test(option.text) && !pattern.test(prompt)))) defects.push("self_contradiction");
  }
  if (rules.includes("sequence_cue") && SEQUENCE_STEM.test(question.prompt ?? "")) {
    const keySteps = stepCount(key.text);
    const verifyOnlyKey = VERIFY_TAIL.test(key.text) && !wrong.some((option) => VERIFY_TAIL.test(option.text));
    if (keySteps >= 3 && wrong.every((option) => stepCount(option.text) < keySteps)) defects.push("sequence_cue:steps");
    if (verifyOnlyKey) defects.push("sequence_cue:verify");
  }
  if (rules.includes("padding_tail")) {
    const context = `${question.prompt ?? ""} ${key.text}`;
    if (wrong.some((option) => PADDING_TAILS.some((pattern) => pattern.test(option.text) && !pattern.test(context)))) defects.push("padding_tail");
  }
  if (rules.includes("repeated_motif")) {
    const context = `${question.prompt ?? ""} ${key.text}`;
    for (const [name, pattern, exempt] of MOTIFS) if (wrong.some((option) => pattern.test(option.text)) && !exempt.test(context)) defects.push(`repeated_motif:${name}`);
  }

  return [...new Set(defects)];
}

/** Rules of a ratchet spec that apply to one unit ("ruleUnits" may limit a rule to some unit prefixes). */
export function rulesForUnit(spec, unit) {
  const rules = Array.isArray(spec) ? [] : spec.rules ?? [];
  const scopes = Array.isArray(spec) ? {} : spec.ruleUnits ?? {};
  return rules.filter((rule) => !scopes[rule] || scopes[rule].some((prefix) => unit === prefix || unit.startsWith(`${prefix}-`)));
}

/** Unit-level key length shares (unique longest / unique shortest option). */
export function keyShares(unitQuestions) {
  let longest = 0;
  let shortest = 0;
  for (const question of unitQuestions) {
    const lengths = question.interaction.options.map((option) => option.text.length);
    const keyLength = split(question).key.text.length;
    const unique = lengths.filter((length) => length === keyLength).length === 1;
    if (unique && keyLength === Math.max(...lengths)) longest += 1;
    if (unique && keyLength === Math.min(...lengths)) shortest += 1;
  }
  return { longest: longest / unitQuestions.length, shortest: shortest / unitQuestions.length };
}


// Node-level rules (listed in a ratchet file as "nodeRules": [...]); decision of 2026-12-05: in every node of a bank the key is
// strictly the longest option in >= 10% and strictly the shortest option in >= 10% of choice_single questions, so that
// neither "pick the longest" nor "never pick the shortest" is a usable strategy across a node.
export const NODE_RULES = ["node_key_length_floor"];
export const NODE_KEY_FLOOR = 0.1;

/** Per-node key length shares (grouped by question.nodeId) and whether each node meets the floor. */
export function nodeKeyLengthFloor(questions, floor = NODE_KEY_FLOOR) {
  const byNode = new Map();
  for (const question of questions.filter(isSingle)) {
    if (!byNode.has(question.nodeId)) byNode.set(question.nodeId, []);
    byNode.get(question.nodeId).push(question);
  }
  return [...byNode].sort(([a], [b]) => a.localeCompare(b)).map(([nodeId, nodeQuestions]) => {
    const { longest, shortest } = keyShares(nodeQuestions);
    return { nodeId, count: nodeQuestions.length, longest, shortest, pass: longest >= floor && shortest >= floor };
  });
}
