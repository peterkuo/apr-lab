# APR Lab — True Loan APR, Upfront Fee & 0% Installment Unmasker

APR Lab (`apr-lab`) is an offline-first, 18-language, currency-agnostic financial calculator built on `calculator-kit` deterministic `BigInt` arithmetic. It unmasks the **True Nominal APR (`12 × r_monthly`, US Regulation Z / Taiwan APR convention)** and **Effective Annual Rate (`EAR / TAEG / Effektivzins = (1 + r_monthly)^12 − 1`, EU/UK compounding convention)** hidden behind:

- **Upfront origination & handling fees** deducted from Day-0 loan proceeds (`t = 0`),
- **Recurring monthly account / admin service fees** added to each payment (`t = 1..N`), and
- **“0% Installment” vs forfeited cash discounts** (e.g., paying `10,000` over 12 months at “0%” instead of `9,500` in cash today = borrowing `9,500` net cash at `9.58%` True APR / `10.01%` EAR).

## Features

- **100% Deterministic `BigInt` Penny-Conserving Math**: Uses `p09Amortize` (`HALF_UP` cent rounding with exact final-period balance clearance) and a two-stage parallel-secant micro-chord IRR solver in `6 × 10^18` fixed-point scale — zero IEEE-754 float drift.
- **Unique Monotone Root Guard**: Enforces strictly positive Day-0 net cash proceeds (`NetProceeds_0 > 0`) and `TotalRepaid >= NetProceeds_0`, retracting all outputs, comparison bars, and export actions immediately on invalid inputs without persisting invalid state to `localStorage`.
- **Default-Deny Privacy**: Runs 100% offline in the browser with zero external requests; `#shareIncludeScenarioBtn` defaults to `false` so shared links never leak personal loan or fee numbers unless explicitly enabled.
- **Portable Offline HTML, CSV & A4 Print**: Downloadable self-contained `offline.html`, UTF-8 BOM CSV export with formula-injection protection, 50-step Undo/Redo, and clean single-column A4 `@media print` audit sheet.

## Local Verification Commands

```powershell
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node ../webapp-kit/tools/test-profile.mjs . --require-confirmed
node ../webapp-kit/tools/verify-calc-app.mjs apr-lab --smoke
```

## License

MIT License · © 2026 TaiOne
