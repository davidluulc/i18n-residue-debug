# Frontend i18n Fix Patterns

Common patterns for fixing Chinese residue in the ShieldAssist frontend.

## Pattern 1: Wrap a hardcoded label with `t()` or `translateReportText`

**Before (bug):**
```tsx
<span className="font-bold text-foreground">{group.label}</span>
```

**After:**
```tsx
<span className="font-bold text-foreground">{t(group.label)}</span>
```

Where `t` is defined as:
```ts
const t = (v?: string | null) => (v ? translateReportText(v, appLanguage) : v);
```

## Pattern 2: Add a dictionary entry

File: `apps/frontend/src/features/onboarding-agent/reportProductFlow.ts`

```ts
const REPORT_PRODUCT_EN_TEXT: Record<string, string> = {
  // existing entries ...
  "??????": "Your English copy",
};
```

Then wrap the rendering with `t()` as in Pattern 1.

## Pattern 3: Fix English-locale data error

File: `apps/frontend/src/i18n/messages/en/userDashboard.ts` (and similar)

**Before (bug):**
```ts
brandName: "\u8B77\u76FE\u63F4\u52A9",  // This IS Chinese, not English
```

**After:**
```ts
brandName: "Shield Assist",
```

Search for these with:
```bash
grep -rn '\\u[0-9A-Fa-f]' apps/frontend/src/i18n/messages/en/
```

## Pattern 4: Conditional brand/logo text

File: `apps/frontend/src/components/layout/PublicTopbar.tsx`

```tsx
function PublicTopbarBrand({ homeLabel, onClick }) {
  const { i18n } = useTranslation("common");
  const isEnglish = i18n.language?.startsWith("en");
  // ...
  return (
    <>
      <span>SHIELD ASSIST</span>
      {isEnglish ? null : (
        <span>Chinese brand subtitle</span>
      )}
    </>
  );
}
```

## Pattern 5: OnboardingCaseReviewModal locale-aware labels

File: `apps/frontend/src/features/onboarding-agent/OnboardingCaseReviewModal.tsx`

```tsx
const isEnglish = (i18n.resolvedLanguage || i18n.language) === "en";
// ...
<label>{isEnglish ? "Victim name" : "?????"}</label>
```

## File locations

| File | What it holds |
|------|---------------|
| `apps/frontend/src/features/onboarding-agent/reportProductFlow.ts` | `REPORT_PRODUCT_EN_TEXT` dictionary + `translateReportText` + `localizeReportText` |
| `apps/frontend/src/features/onboarding-agent/InitialActionReportPage.tsx` | Report page; use `t()` for all labels |
| `apps/frontend/src/features/onboarding-agent/OnboardingChat.tsx` | Chat interface; uses `isEnglish` ternaries |
| `apps/frontend/src/features/onboarding-agent/OnboardingCaseReviewModal.tsx` | Case review modal; `isEnglish` ternaries |
| `apps/frontend/src/components/layout/PublicTopbar.tsx` | Top navigation bar brand name |
| `apps/frontend/src/i18n/messages/en/userDashboard.ts` | Dashboard English copy; check for Chinese-in-english values |
| `apps/frontend/src/i18n/englishResidue.ts` | `warnEnglishResidue` function; console warning on unmatched keys |
