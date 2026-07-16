---
name: i18n-residue-debug
description: Use when finding or fixing missing English translations (Chinese text residue) on ShieldAssist frontend pages in English mode, or when English text leaks into Chinese mode. Covers the locale propagation fix (primary), the scan script for residual detection, and the fallback englishize map as a safety net.
metadata:
  short-description: Debug and fix language residue in ShieldAssist UI
---

# i18n Residue Debug (ShieldAssist)

## Core principle: fix the cause, not the symptom

The root cause of most language residue bugs is not missing translations --
it is **locale leaking across the system boundary**. When the LLM receives
a language instruction meant only for English mode while the user is in
Chinese mode, the LLM outputs the wrong language and no amount of post-hoc
translation can fully fix it.

The fix is a narrow, surgical change: **ensure the LLM language instruction
only fires for English locale, and is absent for Chinese locales.**

## When to use

- English-mode pages show Chinese text.
- Chinese-mode pages show English text.
- Browser console shows `[i18n]` warnings about untranslated characters.

## The fix: locale propagation lock

### The problem (before)

The system prompt passes an "Output language: English" instruction
unconditionally, regardless of locale:

```go
// BUG: fires for ALL locales
systemPrompt += "\nOutput language: English\n"
```

When this leaks into zh-HK or zh-CN mode, the LLM outputs English.
Chinese users see English report text. No translation layer can compensate.

### The fix

Make the language instruction locale-aware. In `runtime.go`, wrap the
output-language directive so it only activates for English locale:

```go
if locale == "en" {
    sb.WriteString("\nOutput language: English\n")
}
```

That's it. This single change is the primary fix. It prevents the LLM from
ever receiving an English-language directive in Chinese mode, and vice versa.

### Verifying the fix

After applying the change:

1. Start the backend and frontend.
2. Switch to English mode, generate an action report -- should be English.
3. Switch to zh-HK mode, generate an action report -- should be Chinese.
4. Switch to zh-CN mode, generate an action report -- should be simplified Chinese.
5. Run `scripts/scan-chinese-residue.js` in English mode -- should be 0 items.

## The safety net: fallback englishize map (for LLM-unavailable paths)

When the LLM is unreachable, the backend uses a rule-based builder
(`initial_action_report_builder.go`) that contains over 400 hardcoded
Chinese string literals. These need English translations for the
English-locale fallback path.

This is a **secondary measure**, needed only because the builder was not
written locale-aware. The primary fix above handles the LLM path.

See `references/fallback-englishize.md` for the implementation template.

## Scan script

`scripts/scan-chinese-residue.js` scans the current page for Han characters
(`\u4e00-\u9fff`) in text nodes, placeholders, aria-labels, titles, and alt
attributes.

Usage:
1. Open the page in English mode.
2. F12 -> Console, paste the script, press Enter.
3. Copy the output under `--- copy below ---`.

Run on both the processing page and the final report page.

## Reference files

| File | Purpose |
|------|---------|
| `scripts/scan-chinese-residue.js` | Browser console scan for residual Chinese |
| `references/fallback-englishize.md` | Complete Go code for the fallback englishize safety net (map + smart template matching + wiring) |
| `references/frontend-fixes.md` | Common frontend i18n fix patterns |

## When this approach works vs when it doesn't

**Primary fix (locale propagation lock):** solves the vast majority of
language residue. LLM outputs the correct language from the start. No
post-hoc translation, no rewrite round-trips, no 416-entry map needed
for the LLM path.

**Fallback englishize map:** only needed when the LLM is unavailable.
Covers the rule-based builder's hardcoded Chinese strings.

**Still fragile:** frontend hardcoded Chinese labels that are rendered
without a `t()` / `translateReportText` wrapper. These need to be fixed
individually (see `references/frontend-fixes.md`).
