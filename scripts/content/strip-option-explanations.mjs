#!/usr/bin/env node
// Removes the retired per-option `explanation` key (interaction.options[].explanation)
// from question JSON files while keeping each file's existing formatting
// (minified or 2-space indented). Usage: node scripts/content/strip-option-explanations.mjs [root...]
import fs from "node:fs";
import path from "node:path";

const roots = process.argv.slice(2);
if (roots.length === 0) roots.push("content");

function* jsonFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* jsonFiles(full);
    else if (entry.isFile() && entry.name.endsWith(".json")) yield full;
  }
}

function strip(node) {
  let removed = 0;
  if (Array.isArray(node)) {
    for (const item of node) removed += strip(item);
    return removed;
  }
  if (node === null || typeof node !== "object") return removed;
  const interaction = node.interaction;
  if (interaction && typeof interaction === "object" && Array.isArray(interaction.options)) {
    for (const option of interaction.options) {
      if (option && typeof option === "object" && Object.prototype.hasOwnProperty.call(option, "explanation")) {
        delete option.explanation;
        removed += 1;
      }
    }
  }
  for (const value of Object.values(node)) removed += strip(value);
  return removed;
}

let files = 0;
let options = 0;
for (const root of roots) {
  for (const file of jsonFiles(root)) {
    const raw = fs.readFileSync(file, "utf8");
    if (!raw.includes('"explanation"')) continue;
    const trailing = raw.endsWith("\n") ? "\n" : "";
    const data = JSON.parse(raw);
    const minified = JSON.stringify(data) + trailing === raw;
    const indented = JSON.stringify(data, null, 2) + trailing === raw;
    if (!minified && !indented) throw new Error(`${file}: unknown JSON formatting, refusing to rewrite`);
    const removed = strip(data);
    if (removed === 0) continue;
    fs.writeFileSync(file, (minified ? JSON.stringify(data) : JSON.stringify(data, null, 2)) + trailing);
    files += 1;
    options += removed;
  }
}
console.log(`removed ${options} option explanations from ${files} files`);
