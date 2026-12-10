// Pre-sample mechanical scan: finds defects that reviewers report as HARD before a 100/300 sample.
// Usage: node presample-scan.mjs <trackId|--all> [--json] [--ids <file>] [--root <content repo dir>]
//   Rules: 1 feedback targets/options/key consistency, 2 option-letter and stale-quote references,
//   3 tool/API output junk and broken text, 4 details copying other fields (WARN, template pattern).
//   Exit code 1 when any ERROR is reported.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RULES = {
  R1: "feedback-target-consistency",
  R2: "option-reference",
  R3: "tool-output-junk",
  R4: "details-copy",
};

const norm = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const fragment = (text, at = 0) => {
  const s = String(text).replace(/\s+/gu, " ");
  const start = Math.max(0, at - 30);
  return (start ? "…" : "") + s.slice(start, start + 90) + (s.length > start + 90 ? "…" : "");
};

// Visible text fields as [label, text] pairs.
export function visibleFields(q) {
  const out = [["prompt", q.prompt]];
  (q.constraints ?? []).forEach((c, i) => out.push([`constraints[${i}]`, c]));
  const it = q.interaction ?? {};
  (it.options ?? []).forEach((o) => out.push([`option.${o.optionId}`, o.text]));
  (it.elements ?? []).forEach((e) => out.push([`element.${e.elementId}`, e.text]));
  (it.dimensions ?? []).forEach((d) => {
    out.push([`dimension.${d.dimensionId}.label`, d.label]);
    (d.values ?? []).forEach((v) => out.push([`dimension.${d.dimensionId}.${v.valueId}`, v.text]));
  });
  const fb = q.feedback ?? {};
  out.push(["reason", fb.reason]);
  (fb.messages ?? []).forEach((m) => out.push([`message.${m.targetId}`, m.text]));
  const detailsObj = fb.details && typeof fb.details === "object" ? fb.details : {};
  if (typeof fb.details === "string") out.push(["details", fb.details]);
  for (const [key, value] of Object.entries(detailsObj)) {
    if (typeof value === "string") out.push([`details.${key}`, value]);
    else if (key === "blocks" && Array.isArray(value)) {
      value.forEach((b, i) => {
        if (b.text) out.push([`details.blocks[${i}]`, b.text]);
        if (b.title) out.push([`details.blocks[${i}].title`, b.title]);
        (b.items ?? []).forEach((item, j) => out.push([`details.blocks[${i}].items[${j}]`, typeof item === "string" ? item : item?.text]));
      });
    }
  }
  return out.filter(([, text]) => typeof text === "string" && text.length);
}

const JUNK = [
  ["tool-quote-seam", /','text':'|"text"\s*:|'text'\s*:/u, "ERROR"],
  ["tool-key", /\b(new_text|old_text|optionId|targetId|questionId)\b/u, "ERROR"],
  ["python-dict", /\{'\w+'\s*:|\['text'\]/u, "ERROR"],
  ["escaped-newline", /\\n|\\t|\\"/u, "WARN", true],
  ["html-br", /<\/?br\s*\/?>/iu, "ERROR", true],
  ["html-tag", /<\/?[a-z][a-z0-9]*\s*\/?>/iu, "WARN", true],
  ["undefined", /\b(undefined|NaN)\b/u, "WARN"],
  ["todo", /\b(TODO|FIXME|TBD|XXX)\b/u, "ERROR"],
  ["null-word", /\bnull\b/u, "WARN"],
  ["double-space", /\S {2,}\S/u, "WARN", true],
];
const stripCode = (text) => text.replace(/`[^`]*`/gu, " ");

function balance(text) {
  const t = stripCode(text).replace(/(^|[;:.]\s+)(?:\d{1,2}|[a-z])\)\s/gu, "$1");
  const count = (re) => (t.match(re) ?? []).length;
  if (count(/\(/gu) !== count(/\)/gu)) return "unbalanced ()";
  if (count(/\[/gu) !== count(/\]/gu)) return "unbalanced []";
  if (count(/\{/gu) !== count(/\}/gu)) return "unbalanced {}";
  if (count(/"/gu) % 2) return "odd double quotes";
  if (count(/“/gu) !== count(/”/gu)) return "unbalanced curly quotes";
  return null;
}

const LETTER_REF = /(?:\b(?:[Oo]ption|[Cc]hoice|[Aa]nswer|[Aa]lternative|[Vv]ariant)s?\s*\(?|(?<![A-Za-z0-9])\()\s*([A-Z])(?![A-Za-z0-9_])\)?/gu;

export function scanQuestion(q) {
  const findings = [];
  const add = (rule, level, where, text, at = 0) => findings.push({ questionId: q.questionId, rule, level, field: where, fragment: fragment(text, at) });
  const it = q.interaction ?? {};
  const type = it.type;
  const options = it.options ?? [];
  const optionIds = options.map((o) => o.optionId);
  const fb = q.feedback ?? {};
  const messages = fb.messages ?? [];
  const keys = type === "choice_single" ? [q.answer?.optionId] : type === "choice_multiple" ? q.answer?.optionIds ?? [] : [];

  // Rule 1: feedback consistency (option-based types only).
  if (type === "choice_single" || type === "choice_multiple") {
    const idSet = new Set(optionIds);
    for (const key of keys) if (!idSet.has(key)) add("R1", "ERROR", "answer", `answer ${key} is not among options [${optionIds.join(",")}]`);
    const targeted = new Set();
    for (const m of messages) {
      targeted.add(m.targetId);
      if (!idSet.has(m.targetId)) add("R1", "ERROR", `message.${m.targetId}`, `message targets missing option ${m.targetId}: ${m.text}`);
      else if (type === "choice_single" && keys.includes(m.targetId)) add("R1", "ERROR", `message.${m.targetId}`, `message for the key option: ${m.text}`);
      else if (type === "choice_multiple") {
        if (m.kind === "wrong_option" && keys.includes(m.targetId)) add("R1", "ERROR", `message.${m.targetId}`, `wrong_option message on a key option: ${m.text}`);
        if (m.kind === "omitted_option" && !keys.includes(m.targetId)) add("R1", "ERROR", `message.${m.targetId}`, `omitted_option message on a distractor: ${m.text}`);
      }
    }
    const missing = optionIds.filter((id) => !keys.includes(id) && !targeted.has(id));
    for (const id of missing) add("R1", type === "choice_single" ? "ERROR" : "WARN", `message.${id}`, `no feedback message for distractor ${id}`);
  } else if (type === "ordering") {
    // Ordering messages target transitions ("a->b"), not single elements: no target check.
  }

  // Rule 2: letter references (only where option ids are letters; otherwise only impossible letters).
  const letterIds = optionIds.length > 0 && optionIds.every((id) => /^[A-Z]$/u.test(id));
  const allText = norm([q.prompt, ...(q.constraints ?? []), ...options.map((o) => o.text), ...(it.elements ?? []).map((e) => e.text)].join(" "));
  const own = new Set([q.prompt, ...(q.constraints ?? []), ...options.map((o) => o.text)]);
  for (const [where, text] of visibleFields(q)) {
    if (own.has(text) && !where.startsWith("details.") && !where.startsWith("message.") && where !== "reason") continue;
    if (where.startsWith("option.") || where.startsWith("element.") || where === "prompt" || where.startsWith("constraints[")) continue;
    if (type === "choice_single" || type === "choice_multiple") {
      for (const m of text.matchAll(LETTER_REF)) {
        const letter = m[1];
        const at = m.index;
        if (letterIds) {
          if (!optionIds.includes(letter)) add("R2", "ERROR", where, `reference to non-existent option ${letter}: ${fragment(text, at)}`, 0);
          else if (where.startsWith("message.") && letter !== where.slice(8) && !keys.includes(letter)) add("R2", "WARN", where, `message mentions another option ${letter}: ${fragment(text, at)}`, 0);
          else if (!where.startsWith("message.")) add("R2", "WARN", where, `letter reference ${letter} (options may be shuffled): ${fragment(text, at)}`, 0);
        } else if (/^(option|choice|answer)/iu.test(m[0])) {
          add("R2", "WARN", where, `letter reference to ${letter} but option ids are not letters: ${fragment(text, at)}`, 0);
        }
      }
      for (const m of text.matchAll(/"([^"]{4,80})"|“([^”]{4,80})”/gu)) {
        const quoted = norm(m[1] ?? m[2]);
        if (quoted && !allText.includes(quoted)) add("R2", "WARN", where, `quoted text not in any option/prompt/constraint: ${m[0]}`);
      }
    }
  }

  // Rule 3: junk and broken text in every visible field.
  for (const [where, text] of visibleFields(q)) {
    if (/^\s*(undefined|null|NaN|None)\s*$/u.test(text)) add("R3", "ERROR", where, `field is only "${text.trim()}"`);
    for (const [name, re, level, skipCode] of JUNK) {
      const hit = (skipCode ? stripCode(text) : text).match(re);
      if (hit) add("R3", level, where, `${name}: ${fragment(text, text.indexOf(hit[0]))}`);
    }
    const bad = balance(text);
    if (bad) add("R3", "WARN", where, `${bad}: ${fragment(text)}`);
  }

  // Rule 4: details copying other fields.
  const details = Object.entries(fb.details && typeof fb.details === "object" ? fb.details : {}).filter(([k, v]) => typeof v === "string" && k !== "url");
  const others = [["prompt", q.prompt], ...(q.constraints ?? []).map((c, i) => [`constraints[${i}]`, c]), ["reason", fb.reason]];
  const seen = new Set();
  for (const [key, value] of details) {
    const n = norm(value);
    if (!n) continue;
    for (const [label, other] of others) if (typeof other === "string" && norm(other) === n) add("R4", "WARN", `details.${key}`, `details.${key} duplicates ${label}: ${fragment(value)}`);
    for (const [key2, value2] of details) {
      const pair = [key, key2].sort().join("|");
      if (key !== key2 && norm(value2) === n && !seen.has(pair)) {
        seen.add(pair);
        add("R4", "WARN", `details.${key}`, `details.${key} duplicates details.${key2}: ${fragment(value)}`);
      }
    }
  }
  return findings;
}

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name.endsWith(".json")) yield full;
  }
}

export async function loadTrack(contentDir, trackId) {
  const questions = [];
  for await (const file of walk(path.join(contentDir, trackId))) {
    let data;
    try { data = JSON.parse(await readFile(file, "utf8")); } catch { continue; }
    if (Array.isArray(data)) questions.push(...data.filter((q) => q && typeof q === "object" && q.interaction && q.questionId));
  }
  return questions;
}

async function main() {
  const args = process.argv.slice(2);
  const flagValue = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const root = path.resolve(flagValue("--root") ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."));
  const idsFile = flagValue("--ids");
  const valueArgs = new Set([flagValue("--root"), idsFile].filter(Boolean));
  const target = args.find((a) => (a === "--all" || !a.startsWith("--")) && !valueArgs.has(a));
  if (!target) {
    console.error("Usage: presample-scan.mjs <trackId|--all> [--json] [--ids <file>] [--root <dir>]");
    process.exit(2);
  }
  const contentDir = path.join(root, "content");
  const tracks = target === "--all"
    ? (await readdir(contentDir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort()
    : [target];
  let only = null;
  if (idsFile) {
    const raw = (await readFile(idsFile, "utf8")).trim();
    only = new Set(raw.startsWith("[") ? JSON.parse(raw) : raw.split(/\s+/u).filter(Boolean));
  }
  const all = [];
  const perBank = {};
  for (const track of tracks) {
    const questions = (await loadTrack(contentDir, track)).filter((q) => !only || only.has(q.questionId));
    if (!questions.length) continue;
    const findings = questions.flatMap(scanQuestion).map((f) => ({ ...f, track }));
    for (const f of findings) all.push(f);
    perBank[track] = { questions: questions.length, byRule: {} };
    for (const f of findings) {
      const slot = (perBank[track].byRule[f.rule] ??= { ERROR: 0, WARN: 0 });
      slot[f.level]++;
    }
  }
  const errors = all.filter((f) => f.level === "ERROR").length;
  if (args.includes("--json")) {
    console.log(JSON.stringify({ findings: all, perBank, errors, warnings: all.length - errors }, null, 2));
  } else {
    for (const f of all) console.log(`${f.questionId} | ${f.rule} ${RULES[f.rule]} | ${f.level} | ${f.fragment}`);
    console.log("\nSummary per bank / rule (ERROR/WARN):");
    for (const [track, info] of Object.entries(perBank)) {
      const parts = Object.keys(RULES).map((r) => `${r}=${info.byRule[r]?.ERROR ?? 0}/${info.byRule[r]?.WARN ?? 0}`);
      console.log(`${track} (${info.questions} questions): ${parts.join(" ")}`);
    }
    console.log(`TOTAL ERROR ${errors} WARN ${all.length - errors}`);
  }
  process.exit(errors ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
