# Fallback Englishize Map (Safety Net)

## When to use

This is a **secondary measure**. The primary fix is the locale propagation
lock in `runtime.go` (see SKILL.md). This fallback map is only needed when:

- The LLM agent is unreachable (network issue, quota exhausted, error).
- The builder (`initial_action_report_builder.go`) generates a fallback report
  with hardcoded Chinese strings that need to be shown in English mode.

The map should NOT be applied to LLM output -- the locale lock already
ensures the LLM outputs the correct language. Applying the map to LLM output
would cause the exact bug we're trying to prevent (English text in Chinese mode).

## Files to create

All in `apps/gateway/internal/logic/intake/`:

1. `initial_action_report_i18n.go` -- 416-entry zh->en map + englishize functions
2. `initial_action_report_i18n_test.go` -- AST safety net test

## File to modify

`generateinitialactionreportlogic.go` -- one wiring point: fallback englishize.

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
// Used ONLY for the fallback path (when LLM is unavailable).
// Do NOT apply to LLM output or it will cause English text in Chinese mode.
var initialActionReportEnMap = map[string]string{
    // Populate with all Chinese string literals from initial_action_report_builder.go.
    // See the AST test below for automated discovery of missing entries.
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

// Smart template matching for fmt.Sprintf-filled strings.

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
                if m == "%%" { return "%" }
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

// englishizeInitialActionReport maps EVERY user-visible Chinese prose field
// to English. Enum/identifier fields (actionType, priority, confidence, etc.)
// are left untouched.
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

// englishizeInitialActionReportIfLocale applies englishize ONLY when locale
// is English. Chinese locales pass through unchanged. This is critical: never
// apply englishize to Chinese-locale reports.
func englishizeInitialActionReportIfLocale(locale string, report types.InitialActionReportResp) types.InitialActionReportResp {
    if normalizeIntakeAgentLocale(locale) != "en" {
        return report
    }
    return englishizeInitialActionReport(report)
}
```

---

## 2. Wiring: generateinitialactionreportlogic.go

Only ONE insertion point -- the fallback return path. The LLM path is already
handled by the locale propagation lock in `runtime.go`.

In `buildInitialActionReport`:

```go
func (l *GenerateInitialActionReportLogic) buildInitialActionReport(
    sessionID string,
    answers map[string]string,
    fallback types.InitialActionReportResp,
    onProgress func(string),
) types.InitialActionReportResp {
    if agentReport, ok := l.generateAgentInitialActionReport(sessionID, answers, fallback, onProgress); ok {
        return agentReport  // LLM path: locale lock handles language, no englishize needed
    }
    // Fallback path: englishize hardcoded Chinese for English-locale users
    locale := answers["__preferred_locale"]
    return englishizeInitialActionReportIfLocale(locale, fallback)
}
```

That's it. No other wiring needed. The old rewrite guard and payload
englishize are deliberately absent -- they were the source of the
"English text in Chinese mode" bug.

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
        t.Fatal("no Han string literals found in initial_action_report_builder.go")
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
        t.Errorf("%d Han string(s) without an English mapping in initialActionReportEnMap:
  %s",
            len(missing), strings.Join(missing, "
  "))
    }
}

func TestInitialActionReportEnglishMapHasNoChineseValues(t *testing.T) {
    for zh, en := range initialActionReportEnMap {
        if strings.IndexFunc(en, func(r rune) bool { return unicode.Is(unicode.Han, r) }) >= 0 {
            t.Errorf("initialActionReportEnMap[%q] = %q contains Han characters", zh, en)
        }
    }
}
```

---

## Populating the map

1. Extract all Chinese string literals from `initial_action_report_builder.go`.
2. Provide English translations. Terminology: fraud=scam, stop-payment, freeze,
   police report, recovery, evidence, lawyer, FPS, HKD, cryptocurrency,
   pig-butchering scam, impersonation, small claims, online gambling.
3. Run the AST test to verify completeness. Approximately 416 entries expected.
