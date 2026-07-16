---
name: i18n-residue-debug
description: Use when finding or fixing missing English translations (Chinese text residue) on ShieldAssist frontend pages in English mode. Covers the browser console scan script for collecting all residual Chinese text, the three-layer fix architecture (frontend dictionary / backend fallback englishize / LLM rewrite guard), and the backend smart-template-matching approach for fmt.Sprintf-filled strings.
metadata:
  short-description: Debug and fix Chinese text residue in English UI mode
---

# i18n Residue Debug (ShieldAssist)

Find and fix Chinese text that leaks into English-mode UI pages.

## When to use

    User reports Chinese-language bug descriptions / "still seeing Chinese in English mode"
- User sees `[i18n] localizeReportText: English text contains untranslated Han characters` in browser console
- After backend or LLM changes, need to verify English-mode pages are clean

## Step 1: Collect all residual Chinese text

The user cannot efficiently copy-paste every piece of leaked Chinese. Instead, give them
this browser console script to run on the affected page in English mode.

Have the user:
1. Open the affected page in **English mode**
2. Open DevTools (F12) -> Console
3. Paste and run the scan script from `scripts/scan-chinese-residue.js`
4. Copy the output under `--- copy below ---` and paste it back to you

The script scans `document.body` text nodes plus `placeholder`, `aria-label`,
`title`, `alt` attributes for any Han characters (`\u4e00-\u9fff`), deduplicates,
and prints each item with its parent element's class/data-testid for context.

**Run on both the loading/processing page and the final report page** if applicable,
since they render different content.

## Step 2: Classify each item by source

Every residual Chinese string comes from exactly one of three sources. Classify
before fixing ? the fix method differs.

### Source A: Frontend hardcoded UI text

Symptoms: short labels, button text, brand names, section headers. The same
string appears in `.tsx` files directly (not via a translation function).

Examples: short labels like section headers, brand name, button text.

Fix:
1. `grep -rn '<chinese-text>' apps/frontend/src/ --include='*.tsx' --include='*.ts'`
2. If already in `REPORT_PRODUCT_EN_TEXT` dictionary (reportProductFlow.ts):
   wrap with `translateReportText(value, appLanguage)` or the component's
   existing `t()` helper. Example: `{group.label}` -> `{t(group.label)}`
3. If not in dictionary: add the zh->en pair to `REPORT_PRODUCT_EN_TEXT`,
   then wrap the rendering with `t()` / `translateReportText`.
4. Check `apps/frontend/src/i18n/messages/en/*.ts` for data errors where
   an English-locale value contains Chinese (e.g. `brandName: "\u8B77..."`).

### Source B: Backend fallback report hardcoded text

Symptoms: longer sentences about recovery, evidence, actions, legal positioning.
The string appears in `initial_action_report_builder.go` as a Go string literal.

Examples: longer sentences about recovery window, evidence gaps, legal positioning.

Fix:
1. Confirm the string is in `initial_action_report_builder.go`:
   `grep -rn '<chinese-text>' apps/gateway/internal/logic/intake/initial_action_report_builder.go`
2. Check if it's in the English map:
   `grep '<chinese-text>' apps/gateway/internal/logic/intake/initial_action_report_i18n.go`
3. If missing, add `"<chinese>": "<english>",` to `initialActionReportEnMap`.
4. If it contains `%s`/`%d` (Sprintf template), see Source B-Template below.

### Source B-Template: Sprintf-filled strings

Symptoms: the runtime text contains filled values (e.g. a time label like "within 24 hours" with a score)
but the map key is the template with %s/%d placeholders.

The smart lookup (`initialActionReportEnLookupSmart`) compiles each `%`-containing
map key into a regex and matches the filled string, then substitutes captures
into the English template. This is already implemented ? you just need to make
sure both the Chinese template and the filled values (e.g. "24???", "USDT /
a time label, a payment method) have entries in the map.

### Source C: LLM-generated text (not in any source file)

Symptoms: the Chinese text does not exist in `initial_action_report_builder.go`
or any frontend file. The LLM generated it freely.

Examples: advisory sentences about preparing a timeline and evidence for police report,
or English sentences with Chinese parenthetical insertions.

Fix:
1. The third-layer guard (`selectInitialActionReportLocaleResponse`) should
   detect Han characters and trigger an automatic LLM rewrite. If it still
   leaks, the rewrite failed.
2. Add the Chinese string to `initialActionReportEnMap` in
   `initial_action_report_i18n.go`. The final-pass `englishizeInitialActionReport`
   (applied to both LLM output and fallback) will then translate it.

## Step 3: The three-layer defense architecture

Understanding which layer catches what:

| Layer | Where | What it catches |
|-------|-------|----------------|
| 1. Backend englishize | `initial_action_report_i18n.go` -> `englishizeInitialActionReport` | All fallback + LLM output Chinese that matches the 416-entry map (exact + smart template) |
| 2. LLM rewrite guard | `initial_action_report_locale.go` -> `selectInitialActionReportLocaleResponse` | LLM output with Han chars -> triggers one rewrite attempt |
| 3. Frontend dictionary | `reportProductFlow.ts` -> `REPORT_PRODUCT_EN_TEXT` + `translateReportText` | Catalog keys, option labels, group labels rendered via `t()` |

Layer 1 is applied to **both** the fallback report path AND the LLM output path
(in `generateinitialactionreportlogic.go`, after `selectInitialActionReportLocaleResponse`).
This is critical ? without it, LLM output bypasses the deterministic map.

## Step 4: Verify the fix

1. Backend: `go vet ./apps/gateway/internal/logic/intake/... && go test ./apps/gateway/internal/logic/intake/...`
2. Frontend: `cd apps/frontend && npx tsc --noEmit`
3. The AST-based test `TestInitialActionReportFallbackStringsAreEnglishMapped`
   will fail if any new Chinese string is added to the builder without a map entry.
4. Have the user re-run the scan script on the affected page -> expect 0 items.

## Fundamental limitations and the path to a permanent fix

### The core problem: this is reactive whack-a-mole, not a structural solution

The entire approach -- the 416-entry englishize map, the smart template matching,
the frontend dictionary -- relies on one assumption: **residual Chinese text is
made of enumerable, fixed values that we can list ahead of time.**

This assumption holds for builder-hardcoded strings (they are in source code,
finite and discoverable). It **does not hold** for LLM-generated text. The LLM
can produce arbitrary Chinese sentences that:

- Have never appeared in the codebase.
- Vary by case details (different scam types produce different phrasing).
- Change when the system prompt or model version is updated.

When this happens, the map has no entry, the smart template has no match, and
the string leaks to the user. The only remediation is reactive: user reports it,
developer adds it to the map. The map is always chasing the LLM's tail.

The rewrite guard (Layer 2) is supposed to be the safety net, but it depends on
the LLM cooperating: if the rewrite attempt also produces Chinese (common when
the text contains amounts, dates, or case-type terms the LLM deems
"untranslatable"), the guard returns the original and the Chinese leaks.

**Bottom line: this method achieves high coverage (likely 95%+), but cannot
guarantee 100%. Every new LLM output path is a potential new leak.**

### Five specific limitations

1. **LLM free-text is unpredictable**: The englishize map only covers strings
   explicitly added. The rewrite guard can fail. There is no way to guarantee
   full coverage of LLM-generated text -- the map grows reactively, one leak
   at a time.

2. **Smart template matching is heuristic**: The regex built from `%s`/`%d`
   templates uses non-greedy capture groups `(.+?)`. If a filled value contains
   characters that match the template delimiter (e.g. the Chinese semicolon
   appears in both the template and the filled value), the regex may mis-parse
   or fail to match. The 11 current templates happen to work, but this is not
   guaranteed for future additions.

3. **User-provided values stay in original language**: Names, account numbers,
   descriptions entered by the user in Chinese are intentionally NOT translated
   (they are in `initialActionReportAllowedSourceValues`). This is by design --
   translating a user's specific bank account name could introduce factual
   errors. But it means some Chinese will always appear in the report for
   users who input Chinese.

4. **Scan script only checks the current DOM**: Dynamically loaded content
   (modals, tooltips, lazy-loaded tabs) won't be caught unless the user
   interacts with them first. The scan is a snapshot, not continuous monitoring.

5. **Coverage is fragmentary**: This skill only covers the
   `initial_action_report` pipeline. Case screening, onboarding chat,
   supplement flow, user dashboard each have their own i18n surface. A leak
   on any non-report page requires a separate investigation.

### The path to a permanent fix: locale-aware generation

The only way to eliminate the whack-a-mole problem entirely is to **never
generate Chinese in the first place when the locale is English**. Instead of
generating Chinese and translating it post-hoc, the builder should generate
English directly.

**Concrete approach**: give the three builder entry functions
(`buildInitialActionReportResp`, `buildNonFraudInitialActionReportResp`,
`buildUnclearInitialActionReportResp`) a `locale string` parameter, and at each
string literal site, branch on locale:

```go
// Before (current):
bandLabel := "\u6709\u4e00\u5b9a..." // Chinese: "has some chance, must use formal channels"

// After (target):
bandLabel := boolText(isEnglish,
    "Some chance -- act now via formal channels",
    "\u6709\u4e00\u5b9a...",  // same Chinese string)
```

This is a large refactor (416 string literals across 90+ functions), but:
- It is deterministic: no regex heuristics, no map lookups, no rewrite rounds.
- It is complete by construction: the builder never produces Chinese in en mode.
- The AST test (`TestInitialActionReportFallbackStringsAreEnglishMapped`)
  already enforces that every Chinese literal has a map entry, so the
  refactor can proceed incrementally: convert one function at a time, and the
  test will flag any string you miss.

For LLM output, the permanent fix is to make the system prompt so strong that
the LLM reliably outputs English (or to add a post-generation JSON field-level
language validator that rejects and retries, rather than a soft "rewrite if
Han detected" guard). The current rewrite guard is a good interim measure but
is not a guarantee.

**Migration path**: the current englishize map and rewrite guard should be kept
as a safety net during and after the locale-aware refactor. They cost nothing
at runtime (map lookup is O(1)) and provide defense-in-depth. The refactor
reduces the number of times the safety net is needed; the safety net catches
the cases the refactor hasn't reached yet.

## File reference

| File | Purpose |
|------|---------|
| `apps/gateway/internal/logic/intake/initial_action_report_i18n.go` | 416-entry zh->en map + `englishizeInitialActionReport` + smart template matching |
| `apps/gateway/internal/logic/intake/initial_action_report_locale.go` | LLM rewrite guard (`selectInitialActionReportLocaleResponse`) |
| `apps/gateway/internal/logic/intake/initial_action_report_i18n_test.go` | AST test: builder strings must all be in the map |
| `apps/gateway/internal/logic/intake/generateinitialactionreportlogic.go` | Wiring point: englishize applied to both LLM output and fallback |
| `apps/gateway/internal/logic/intake/initial_action_report_builder.go` | Source of all 416 hardcoded Chinese strings (do NOT add Chinese here without map entry) |
| `apps/frontend/src/features/onboarding-agent/reportProductFlow.ts` | `REPORT_PRODUCT_EN_TEXT` dictionary + `translateReportText` |
| `apps/frontend/src/features/onboarding-agent/InitialActionReportPage.tsx` | Report page renderer; use `t()` wrapper for all labels |
