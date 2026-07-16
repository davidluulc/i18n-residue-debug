# Backend i18n Implementation Reference

This is the complete code template for the three backend files that make up the
action report English-locale pipeline. These files do NOT exist in the current
codebase -- create them as described below.

## Files to create

All files go in `apps/gateway/internal/logic/intake/`:

1. `initial_action_report_i18n.go` -- 416-entry zh->en map + englishize functions + smart template matching
2. `initial_action_report_locale.go` -- LLM rewrite guard
3. `initial_action_report_i18n_test.go` -- AST-based safety net test

## File to modify

`generateinitialactionreportlogic.go` -- two wiring points (payload englishize, fallback englishize)

---

## 1. initial_action_report_i18n.go

```go
package intake

import (
    "regexp"
    "strings"

    "shieldassist/apps/gateway/internal/types"
)

// initialActionReportEnMap maps zh-HK/zh-CN fallback prose to English.
var initialActionReportEnMap = map[string]string{
    // === EXACT-MATCH ENTRIES ===
    // Add entries as they are discovered. Each key is the exact Chinese string
    // from initial_action_report_builder.go. Examples:
    //
    // "??????????????": "Some chance -- act now via formal channels",
    // "????????": "Completeness of recipient details",
    // "??????????????????????????????????????????":
    //     "This score is only used to rank the priority of stop-payment, reporting, and record preservation; it does not represent any commitment by the platform, bank, or any institution to recover funds.",
    //
    // === TEMPLATE ENTRIES (contain %s/%d) ===
    // These are handled by the smart lookup below. Example:
    //
    // "???????%s?+%d???????%s?+%d??":
    //     "Most recent payment time: %s (+%d); payment method: %s (+%d).",
    //
    // The full 416-entry map should be populated by extracting all Chinese
    // string literals from initial_action_report_builder.go and providing
    // their English translations.
}

func initialActionReportEnLookup(text string) string {
    if en, ok := initialActionReportEnMap[text]; ok && en != "" {
        return en
    }
    return text
}

func initialActionReportEnLookupSlice(values []string) []string {
    if values == nil {
        return nil
    }
    out := make([]string, len(values))
    for i, v := range values {
        out[i] = initialActionReportEnLookup(v)
    }
    return out
}

// ---- Smart template matching ----

var initialActionReportEnTemplates = func() []struct {
    pattern *regexp.Regexp
    english string
} {
    var out []struct {
        pattern *regexp.Regexp
        english string
    }
    for zh, en := range initialActionReportEnMap {
        if !strings.Contains(zh, "%") {
            continue
        }
        rePattern := regexp.MustCompile(`%([sd%])`).ReplaceAllStringFunc(
            regexp.QuoteMeta(zh),
            func(m string) string {
                if m == "%%" {
                    return "%"
                }
                return `(.+?)`
            },
        )
        compiled, err := regexp.Compile("^" + rePattern + "$")
        if err != nil {
            continue
        }
        out = append(out, struct {
            pattern *regexp.Regexp
            english string
        }{compiled, en})
    }
    return out
}()

func initialActionReportEnLookupSmart(text string) string {
    if en := initialActionReportEnLookup(text); en != text {
        return en
    }
    for _, tmpl := range initialActionReportEnTemplates {
        matches := tmpl.pattern.FindStringSubmatch(text)
        if matches == nil {
            continue
        }
        result := tmpl.english
        groupIdx := 1
        for strings.Contains(result, "%s") || strings.Contains(result, "%d") {
            if groupIdx >= len(matches) {
                break
            }
            captured := initialActionReportEnLookup(matches[groupIdx])
            if idx := strings.Index(result, "%s"); idx >= 0 {
                result = result[:idx] + captured + result[idx+2:]
            } else if idx := strings.Index(result, "%d"); idx >= 0 {
                result = result[:idx] + captured + result[idx+2:]
            }
            groupIdx++
        }
        result = strings.ReplaceAll(result, "%%", "%")
        return result
    }
    return text
}

func initialActionReportEnLookupSmartSlice(values []string) []string {
    if values == nil {
        return nil
    }
    out := make([]string, len(values))
    for i, v := range values {
        out[i] = initialActionReportEnLookupSmart(v)
    }
    return out
}

// ---- Main englishize function ----

// englishizeInitialActionReport maps every user-visible Chinese prose field
// to its English rendering. Enum/identifier fields (id, status, actionType,
// priority, reportKind, confidence, recovery band/level) are left untouched.
func englishizeInitialActionReport(report types.InitialActionReportResp) types.InitialActionReportResp {
    report.Summary.CaseType = initialActionReportEnLookupSmart(report.Summary.CaseType)
    report.Summary.Amount = initialActionReportEnLookupSmart(report.Summary.Amount)
    report.Summary.PaymentMethod = initialActionReportEnLookupSmart(report.Summary.PaymentMethod)
    report.Summary.ContactChannel = initialActionReportEnLookupSmart(report.Summary.ContactChannel)
    report.Summary.UserLocation = initialActionReportEnLookupSmart(report.Summary.UserLocation)

    for i := range report.ImmediateActions {
        report.ImmediateActions[i].Title = initialActionReportEnLookupSmart(report.ImmediateActions[i].Title)
        report.ImmediateActions[i].Reason = initialActionReportEnLookupSmart(report.ImmediateActions[i].Reason)
    }

    report.Judgment.PreliminaryCaseType = initialActionReportEnLookupSmart(report.Judgment.PreliminaryCaseType)
    report.Judgment.LegalPositioning = initialActionReportEnLookupSmartSlice(report.Judgment.LegalPositioning)
    report.Judgment.RiskWarnings = initialActionReportEnLookupSmartSlice(report.Judgment.RiskWarnings)

    report.Completeness.MissingCriticalFacts = initialActionReportEnLookupSmartSlice(report.Completeness.MissingCriticalFacts)

    report.RecoveryAssessment.BandLabel = initialActionReportEnLookupSmart(report.RecoveryAssessment.BandLabel)
    report.RecoveryAssessment.Factors = initialActionReportEnLookupSmartSlice(report.RecoveryAssessment.Factors)
    report.RecoveryAssessment.Explanation = initialActionReportEnLookupSmartSlice(report.RecoveryAssessment.Explanation)
    report.RecoveryAssessment.RequiredInputs = initialActionReportEnLookupSmartSlice(report.RecoveryAssessment.RequiredInputs)
    report.RecoveryAssessment.MissingInputs = initialActionReportEnLookupSmartSlice(report.RecoveryAssessment.MissingInputs)

    report.ReportGuide.Channels = initialActionReportEnLookupSmartSlice(report.ReportGuide.Channels)
    report.ReportGuide.Preparation = initialActionReportEnLookupSmartSlice(report.ReportGuide.Preparation)
    report.ReportGuide.TalkingPoints = initialActionReportEnLookupSmartSlice(report.ReportGuide.TalkingPoints)

    report.BankAdvice = initialActionReportEnLookupSmartSlice(report.BankAdvice)

    report.EvidenceGaps.Existing = initialActionReportEnLookupSmartSlice(report.EvidenceGaps.Existing)
    report.EvidenceGaps.Missing = initialActionReportEnLookupSmartSlice(report.EvidenceGaps.Missing)
    report.EvidenceGaps.NextUploads = initialActionReportEnLookupSmartSlice(report.EvidenceGaps.NextUploads)

    report.Support.EmotionalSupport = initialActionReportEnLookupSmartSlice(report.Support.EmotionalSupport)
    report.Support.ProfessionalHelp = initialActionReportEnLookupSmartSlice(report.Support.ProfessionalHelp)

    return report
}

func englishizeInitialActionReportIfLocale(locale string, report types.InitialActionReportResp) types.InitialActionReportResp {
    if normalizeIntakeAgentLocale(locale) != "en" {
        return report
    }
    return englishizeInitialActionReport(report)
}

func englishizeEvidenceAnalysisContextIfLocale(locale string, ctx map[string]any) map[string]any {
    if normalizeIntakeAgentLocale(locale) != "en" {
        return ctx
    }
    if gaps, ok := ctx["fallbackEvidenceGaps"].(types.InitialActionReportEvidenceGapsDto); ok {
        gaps.Existing = initialActionReportEnLookupSmartSlice(gaps.Existing)
        gaps.Missing = initialActionReportEnLookupSmartSlice(gaps.Missing)
        gaps.NextUploads = initialActionReportEnLookupSmartSlice(gaps.NextUploads)
        ctx["fallbackEvidenceGaps"] = gaps
    }
    if recovery, ok := ctx["recoveryAssessment"].(types.InitialActionReportRecoveryDto); ok {
        recovery.BandLabel = initialActionReportEnLookupSmart(recovery.BandLabel)
        recovery.Factors = initialActionReportEnLookupSmartSlice(recovery.Factors)
        recovery.Explanation = initialActionReportEnLookupSmartSlice(recovery.Explanation)
        recovery.MissingInputs = initialActionReportEnLookupSmartSlice(recovery.MissingInputs)
        ctx["recoveryAssessment"] = recovery
    }
    if summary, ok := ctx["summary"].(types.InitialActionReportSummaryDto); ok {
        summary.CaseType = initialActionReportEnLookupSmart(summary.CaseType)
        summary.Amount = initialActionReportEnLookupSmart(summary.Amount)
        summary.PaymentMethod = initialActionReportEnLookupSmart(summary.PaymentMethod)
        summary.ContactChannel = initialActionReportEnLookupSmart(summary.ContactChannel)
        summary.UserLocation = initialActionReportEnLookupSmart(summary.UserLocation)
        ctx["summary"] = summary
    }
    return ctx
}
```

---

## 2. initial_action_report_locale.go

```go
package intake

import (
    "strings"
    "unicode"

    "shieldassist/apps/gateway/internal/types"
)

func initialActionReportGeneratedProse(report types.InitialActionReportResp) []string {
    var texts []string
    texts = append(texts, report.Summary.CaseType, report.Summary.Amount,
        report.Summary.PaymentMethod, report.Summary.ContactChannel, report.Summary.UserLocation)

    for _, action := range report.ImmediateActions {
        texts = append(texts, action.Title, action.Reason)
    }

    texts = append(texts, report.Judgment.PreliminaryCaseType)
    texts = append(texts, report.Judgment.LegalPositioning...)
    texts = append(texts, report.Judgment.RiskWarnings...)

    texts = append(texts, report.Completeness.MissingCriticalFacts...)

    if report.RecoveryAssessment.BandLabel != "" {
        texts = append(texts, report.RecoveryAssessment.BandLabel)
    }
    texts = append(texts, report.RecoveryAssessment.Factors...)
    texts = append(texts, report.RecoveryAssessment.Explanation...)
    texts = append(texts, report.RecoveryAssessment.MissingInputs...)

    texts = append(texts, report.ReportGuide.Channels...)
    texts = append(texts, report.ReportGuide.Preparation...)
    texts = append(texts, report.ReportGuide.TalkingPoints...)

    texts = append(texts, report.BankAdvice...)

    texts = append(texts, report.EvidenceGaps.Existing...)
    texts = append(texts, report.EvidenceGaps.Missing...)
    texts = append(texts, report.EvidenceGaps.NextUploads...)

    texts = append(texts, report.Support.EmotionalSupport...)
    texts = append(texts, report.Support.ProfessionalHelp...)

    return texts
}

func initialActionReportAllowedSourceValues(answers map[string]string) []string {
    sourceKeys := []string{
        "case_subject", "victim_name", "scammer_account", "scammer_platform",
        "payee_name", "payee_account", "supplement_statement",
        "screening_story", "description", "case_summary",
        "fraud_type", "suspected_case_type", "payment_method",
        "transfer_method", "contact_channel", "claimed_identity",
        "held_clues", "help_goal", "emotional_state",
        "first_contact_date", "discovery_date", "payment_amount",
        "user_region", "hk_connection",
    }
    var values []string
    for _, key := range sourceKeys {
        if v := strings.TrimSpace(answers[key]); v != "" {
            values = append(values, v)
        }
    }
    return values
}

func initialActionReportNeedsEnglishRewrite(report types.InitialActionReportResp, allowedSourceValues []string) bool {
    for _, text := range initialActionReportGeneratedProse(report) {
        cleaned := text
        for _, allowed := range allowedSourceValues {
            allowed = strings.TrimSpace(allowed)
            if allowed != "" {
                cleaned = strings.ReplaceAll(cleaned, allowed, "")
            }
        }
        if strings.IndexFunc(cleaned, func(r rune) bool { return unicode.Is(unicode.Han, r) }) >= 0 {
            return true
        }
    }
    return false
}

func initialActionReportRewriteInstruction() string {
    return "Rewrite the previous InitialActionReport JSON entirely in English. Every user-visible prose field must be in English. Preserve exact user-provided names, account values, identifiers, and quoted evidence without translation. Return the same JSON structure with the same factual content."
}

func selectInitialActionReportLocaleResponse(
    locale string,
    first types.InitialActionReportResp,
    answers map[string]string,
    rewrite func() (types.InitialActionReportResp, error),
) (types.InitialActionReportResp, bool) {
    if normalizeIntakeAgentLocale(locale) != "en" {
        return first, false
    }
    allowed := initialActionReportAllowedSourceValues(answers)
    if !initialActionReportNeedsEnglishRewrite(first, allowed) {
        return first, false
    }
    rewritten, err := rewrite()
    if err == nil && validInitialActionReport(rewritten) && !initialActionReportNeedsEnglishRewrite(rewritten, allowed) {
        return rewritten, true
    }
    return first, false
}
```

---

## 3. initial_action_report_i18n_test.go

```go
package intake

import (
    "go/ast"
    "go/parser"
    "go/token"
    "strconv"
    "strings"
    "testing"
    "unicode"
)

func TestInitialActionReportFallbackStringsAreEnglishMapped(t *testing.T) {
    fset := token.NewFileSet()
    file, err := parser.ParseFile(fset, "initial_action_report_builder.go", nil, parser.ParseComments)
    if err != nil {
        t.Fatalf("parse initial_action_report_builder.go: %v", err)
    }

    collected := map[string]bool{}
    ast.Inspect(file, func(n ast.Node) bool {
        lit, ok := n.(*ast.BasicLit)
        if !ok || lit.Kind != token.STRING {
            return true
        }
        value, err := strconv.Unquote(lit.Value)
        if err != nil {
            return true
        }
        if strings.IndexFunc(value, func(r rune) bool { return unicode.Is(unicode.Han, r) }) >= 0 {
            collected[value] = true
        }
        return true
    })

    if len(collected) == 0 {
        t.Fatal("no Han string literals found in initial_action_report_builder.go; the test is misconfigured or the file moved")
    }

    missing := []string{}
    for text := range collected {
        en, ok := initialActionReportEnMap[text]
        if !ok {
            missing = append(missing, text)
            continue
        }
        if strings.TrimSpace(en) == "" {
            missing = append(missing, text+" (empty English value)")
        }
    }

    if len(missing) > 0 {
        t.Errorf("initial_action_report_builder.go has %d Han string literal(s) without an English mapping in initialActionReportEnMap. Add them to initialActionReportEnMap in initial_action_report_i18n.go:
  %s",
            len(missing), strings.Join(missing, "
  "))
    }
}

func TestInitialActionReportEnglishMapHasNoChineseValues(t *testing.T) {
    for zh, en := range initialActionReportEnMap {
        if strings.IndexFunc(en, func(r rune) bool { return unicode.Is(unicode.Han, r) }) >= 0 {
            t.Errorf("initialActionReportEnMap[%q] = %q contains Han characters; should be pure English", zh, en)
        }
    }
}
```

---

## 4. Wiring: generateinitialactionreportlogic.go

Two insertion points are needed in the existing file:

### 4a. Payload englishize (inside `generateAgentInitialActionReport`)

Before `json.Marshal`:

```go
locale := answers["__preferred_locale"]
// In English locale, map the fallback prose to English before feeding it
// to the agent so the generated reply is not polluted by Chinese context.
enFallback := englishizeInitialActionReportIfLocale(locale, fallback)
enEvidenceCtx := englishizeEvidenceAnalysisContextIfLocale(
    locale,
    buildInitialActionReportEvidenceAnalysisContext(fallback),
)
payload, err := json.Marshal(map[string]any{
    "intakeSessionId":         sessionID,
    "locale":                  normalizeIntakeAgentLocale(locale),
    "answers":                 answers,
    "evidenceAnalysisContext": enEvidenceCtx,
    "fallbackReport":          enFallback,
})
```

### 4b. LLM output englishize (before `markInitialActionReportSourceObservability`)

```go
// Final English-locale pass: map any residual Chinese prose to English
// using the deterministic fallback table + smart template matching.
report = englishizeInitialActionReportIfLocale(locale, report)
markInitialActionReportSourceObservability(&report.Source, started, chatResult.Usage)
return report, true
```

### 4c. Fallback return englishize (inside `buildInitialActionReport`)

At the fallback return path:

```go
func (l *GenerateInitialActionReportLogic) buildInitialActionReport(
    sessionID string,
    answers map[string]string,
    fallback types.InitialActionReportResp,
    onProgress func(string),
) types.InitialActionReportResp {
    if agentReport, ok := l.generateAgentInitialActionReport(sessionID, answers, fallback, onProgress); ok {
        return agentReport
    }
    locale := answers["__preferred_locale"]
    return englishizeInitialActionReportIfLocale(locale, fallback)
}
```

---

## Populating the map

The map starts empty. To populate it:

1. Extract all Chinese string literals from `initial_action_report_builder.go` (use the AST test pattern above or a Python script).
2. Provide English translations for each, respecting the business terminology
   (see the terminology guide in SKILL.md).
3. Run `go test ./apps/gateway/internal/logic/intake/ -run TestInitialActionReportFallbackStringsAreEnglishMapped`
   to verify every Chinese literal has a map entry.

The map should have approximately 416 entries when complete.
