---
name: i18n-residue-debug
description: Use when finding or fixing missing English translations (Chinese text residue) on ShieldAssist frontend pages in English mode. Covers the browser console scan script, three-source classification, three-layer defense architecture, smart template matching, and locale-aware builder refactor guidance.
metadata:
  short-description: Debug and fix Chinese text residue in English UI mode
---

# i18n Residue Debug (ShieldAssist)

Find and fix Chinese text that leaks into English-mode UI pages, with an emphasis
on the action report pipeline.

## When to use

- User reports Chinese characters appearing in English mode.
- Browser console shows `[i18n] localizeReportText: English text contains untranslated Han characters`.
- After backend or LLM prompt changes, you need to verify pages are clean.

## Quick decision tree

When a scan report item arrives, follow this path:

1. `grep` the item text in `initial_action_report_builder.go`
   - **Found** -> Source B (backend fallback). Go to Source B below.
   - **Not found** -> Step 2.

2. `grep` in `apps/frontend/src/*.tsx`
   - **Found** -> Source A (frontend hardcoded). Go to Source A below.
   - **Not found** -> Source C (LLM-generated). Go to Source C below.

## Step 1: Collect all residual Chinese text

Give the user `scripts/scan-chinese-residue.js`. They run it in the browser console
(DevTools F12) on the affected page in English mode, then paste the output back.

Run on both the processing/loading page and the final report page.

## Step 2: Fix by source

### Source A: Frontend hardcoded UI text

Short labels, button text, brand names, section headers that appear literally
in `.tsx` files.

1. Search: `grep -rn '<text>' apps/frontend/src/ --include='*.tsx' --include='*.ts'`
2. If already in `REPORT_PRODUCT_EN_TEXT` dictionary: wrap with `t()` or
   `translateReportText(value, appLanguage)`.
3. If not in dictionary: add a zh->en pair, then wrap the rendering.
4. Also check `apps/frontend/src/i18n/messages/en/*.ts` for English-locale
   values that accidentally contain Chinese (e.g. `brandName: "Chinese text"`).

See `references/frontend-fixes.md` for common patterns and exact code.

### Source B: Backend fallback hardcoded text

Longer sentences about recovery, evidence, actions, legal positioning.
The string exists verbatim in `initial_action_report_builder.go`.

Fix:
1. Confirm the string is in the builder.
2. Add a `"<Chinese>": "<English>",` entry to `initialActionReportEnMap`
   in `initial_action_report_i18n.go`.
3. If the string contains `%s`/`%d` (an `fmt.Sprintf` template),
   see Source B-Template below.

See `references/backend-implementation.md` for the full file templates.

### Source B-Template: Sprintf-filled strings

When the runtime text shows filled values (e.g. "Most recent payment time:
within 24 hours (+40)") but the map key is a template ("Most recent payment
time: %s (+%d)"), the smart lookup in `initialActionReportEnLookupSmart`
handles it via regex. Make sure both the Chinese template and the fill-in
values (e.g. "within 24 hours", "USDT / cryptocurrency") have map entries.

The smart template mechanism is documented in `references/backend-implementation.md`.

### Source C: LLM-generated text

The string does not exist in the builder or any frontend file. The LLM
generated it freely.

Fix:
1. The rewrite guard (`selectInitialActionReportLocaleResponse`) should
   detect Han characters and trigger an automatic rewrite. If it still
   leaks, add the string to `initialActionReportEnMap` as a last-resort
   patch.
2. Consider: is the LLM system prompt producing this systematically?
   A prompt fix may be more effective than patching the map.

## Three-layer defense architecture

| Layer | Where | What it catches |
|-------|-------|----------------|
| 1. Backend englishize | `initial_action_report_i18n.go` | All fallback + LLM output Chinese matching the map (exact + smart template) |
| 2. LLM rewrite guard | `initial_action_report_locale.go` | LLM output with Han chars -> one rewrite attempt |
| 3. Frontend dictionary | `reportProductFlow.ts` | Catalog keys, option labels, group labels via `t()` |

## Step 3: Verify the fix

1. Backend: `go vet ./apps/gateway/internal/logic/intake/... && go test ./apps/gateway/internal/logic/intake/...`
2. Frontend: `cd apps/frontend && npx tsc --noEmit`
3. `TestInitialActionReportFallbackStringsAreEnglishMapped` will fail if any
   new Chinese string is added to the builder without a map entry.
4. Have the user re-run the scan script -- expect 0 items.

## Limitations

1. **LLM free-text is unpredictable**: the englishize map only covers strings
   explicitly added. The rewrite guard can fail. The map grows reactively.
2. **Smart template matching is heuristic**: regex `(.+?)` non-greedy groups
   can mis-parse if the template delimiter appears in a filled value.
3. **User-provided values stay in original language**: names, accounts,
   descriptions entered in Chinese are not translated by design.
4. **Scan script only checks the current DOM**: modals, hover tooltips,
   lazy-loaded tabs need the user to interact first.
5. **Coverage is fragmentary**: this skill covers `initial_action_report`.
   Other pages (case screening, onboarding chat, supplement flow, dashboard)
   have separate i18n pipelines.

## Path to a permanent fix

The only way to eliminate the reactive patching pattern is to **never
generate Chinese when the locale is English**. The builder should branch
on locale at each string literal site, producing English directly.

This is a 416-string refactor across 90+ functions. It is deterministic
and complete by construction. The AST test ensures no string is missed.
See `references/backend-implementation.md` for the target pattern.

## Reference files

| File | Content |
|------|---------|
| `scripts/scan-chinese-residue.js` | Browser console scan script |
| `references/backend-implementation.md` | Full Go code: englishize map, smart lookup, rewrite guard, builder wiring, AST test |
| `references/frontend-fixes.md` | Common frontend i18n fix patterns |

## When this skill helps vs when it doesn't

**Helps most:** post-release Chinese residue on the action report page in
English mode. The scan + classify + layer pipeline covers ~95% of cases.

**Not enough:** pre-release i18n design, non-report pages, or when the LLM
is systematically outputting Chinese despite locale instructions. In those
cases fix the root cause (system prompt, locale propagation) rather than
patching the map.
