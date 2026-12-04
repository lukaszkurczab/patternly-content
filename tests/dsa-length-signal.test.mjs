import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Quality regression: in reviewed DSA families the accepted option of a
// single-choice question must not stand out by length (December 2026 audit).
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content', 'coding-interview-dsa-problem-solving');
const REVIEWED = { contrast_stack_vs_monotonic_stack_intro: 3, arrays_and_strings: 3, sorting_based: 3, bit_manipulation: 3, stack: 3, recursion_basics: 3, math_and_geometry: 3, intervals: 3, backtracking: 3, complexity_and_constraints: 3, contrast_sliding_window_vs_prefix_sums: 3, prefix_sums: 3, heap_priority_queue: 3, hash_map_and_set: 3, graph_traversal: 3, strategy_selection_core: 3, tree_traversal: 3, dynamic_programming_intro: 3, linked_list: 3, contrast_hash_map_vs_sorting: 3, greedy_intro: 3, contrast_binary_search_vs_linear_scan: 2, contrast_two_pointers_vs_sliding_window: 2 };

function* questions(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* questions(full);
    else if (entry.name.endsWith('.json')) yield* JSON.parse(fs.readFileSync(full, 'utf8'));
  }
}

for (const [family, allowed] of Object.entries(REVIEWED)) {
  test(`DSA ${family}: at most ${allowed} questions with a clearly longest key`, () => {
    const bad = [];
    for (const q of questions(path.join(root, family))) {
      if (q.interaction?.type !== 'choice_single') continue;
      const key = q.answer.optionId;
      const lens = q.interaction.options.map((o) => [o.optionId, o.text.length]);
      const keyLen = lens.find(([id]) => id === key)[1];
      const longest = Math.max(...lens.filter(([id]) => id !== key).map(([, n]) => n));
      if (keyLen > 1.3 * longest) bad.push(q.questionId);
    }
    assert.ok(bad.length <= allowed, bad.join(', '));
  });
}
