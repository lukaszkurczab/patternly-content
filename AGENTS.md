# Patternly Content repository instructions

Personal workflow, model selection, proportionate design review and learning-system guidance follow the global working agreements. Keep repository-specific paths, commands and content contracts here when needed; do not duplicate global review or scoring rules.

Documentation is maintained only in the [Patternly vault](../../../Vaults/Patternly/Start.md). Read its [AGENTS](../../../Vaults/Patternly/AGENTS.md), [sole plan](../../../Vaults/Patternly/Ogólne/docs/PATTERNLY-WORKING-PLAN.md) and [sole state](../../../Vaults/Patternly/Ogólne/WORKING_STATE.md). See the [private repository](https://github.com/lukaszkurczab/obsidian-vaults/tree/main/Patternly) outside this workspace. Do not recreate documentation copies. Source, configuration, fixtures and machine-consumed evidence stay in this repository. Check the current diff before editing and preserve unrelated WIP.

The owner's 2026-10-19 policy keeps one current canonical source set. Normal checks and builds use current source and temporary/generated output, without reconstructing historical banks or proof chains. Current content identity is derived from actual validation; it does not claim semantic approval or authorize publication. Keep meaningful current regression cases, attribution, source registries and current audit contracts. Do not recreate `evidence` or `artifacts` as an archive, or move their contents under another name. Exact historical source is recoverable from Git on explicit request; application history must never resolve an old reference to a different current question.

## Content PR procedure (current audit state is derived, not committed)

`config/current-content-audit-state.json` is derived output of the committed content, config, schemas and audit scripts. It is gitignored and must not be committed (a test fails if it is tracked). It used to be committed in every content PR, so each merge invalidated all other open PRs.

- Content PR: change only content, config, tests and scripts. Do not run `reconcile.mjs` to produce a state file for the PR and do not commit one. Run `npm run audit:state` (about 1-2 min) only when you want a local copy; `npm test` regenerates it first, and tests that read it generate it when it is missing.
- CI (`content` check) regenerates the state from the PR content with the same production reconcile, validates it against `config/current-content-audit-contract.json` and runs the whole suite against it, including the source-identity checks. Content that does not satisfy the audit contract fails there, exactly as before.
- Merge: once `content` is green, merge. Do not rebase just because another PR merged. Branch protection does not require an up-to-date branch, and no state file can conflict. A semantic conflict in the same bank files still needs a normal rebase.
- Old PR branches that still contain a state-file change: rebase on `master`, resolve the modify/delete conflict with `git rm --cached config/current-content-audit-state.json` (keep the file out of the commit), continue, push.
- Reviews, if a review register is ever introduced, belong in the committed input `config/current-content-audit-input.json` (read by `npm run audit:state`), never in the derived state.

## Quality ratchet (per bank, regressions only)

`config/quality-ratchet/<bankId>.json` (`{"bankId": "...", "units": ["<mentalUnitId>", ...]}`) lists the units a bank thread declares done. One file per bank, so threads do not conflict. `tests/quality-ratchet.test.mjs` enforces for each listed unit: key longest in at most 30% and shortest in at most 40% of questions, no key at 1.3x or 0.75x of the nearest option, consistent end punctuation, no absolute or hedge word only in distractors, no two distractors with the same first three words, no distractor phrase repeated in more than 5 questions of the bank, wrong-option feedback of at least 8 words.
Add a unit only after you have read its questions; check candidates with `node scripts/content-audit/cert-quality/ratchet-scan.mjs <bankId> [unit-prefix] [--list]`. The ratchet only prevents regressions and is no substitute for reading questions. Never remove a unit to make a test pass; fix the question.
