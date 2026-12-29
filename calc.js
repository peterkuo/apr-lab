'use strict';

// Single-source-of-truth adapter for APR Lab (True Nominal APR, Effective Annual Rate EAR/TAEG,
// Upfront Origination Fee & 0%-Installment vs Forfeited Cash-Discount Unmasker),
// delegating 100% of amortization, net-proceeds guards, and IRR solving to calculator-kit + descriptor.
const AprLabCalc = (() => {
const isNodeCjs = typeof module !== 'undefined' && typeof require === 'function';
const CK = isNodeCjs
  ? require('./calc-kit.js')
  : (typeof CalculatorKit !== 'undefined' ? CalculatorKit : null);
const DESCRIPTOR = isNodeCjs
  ? require('./calc-descriptor.js')
  : (typeof CalculatorDescriptor !== 'undefined' ? CalculatorDescriptor : null);

if (!CK || !DESCRIPTOR) {
  throw new Error('CalculatorKit runtime and CalculatorDescriptor must be loaded before calc.js');
}

const kitEngine = CK.createCalculatorEngine(DESCRIPTOR);
const builtinRegistry = CK.createBuiltinFormulaRegistry();
const amortModule = builtinRegistry.get('finance.amortization');

const CALC_META = Object.freeze({
  id: DESCRIPTOR.id,
  ruleSetId: DESCRIPTOR.ruleSets[0].id,
  effectiveFrom: DESCRIPTOR.LAW_META.effectiveFrom,
  authority: DESCRIPTOR.LAW_META.authority
});

const CURRENCY_OPTIONS = Object.freeze(['$', '€', '£', '¥', 'NT$', '₩', '₹', '']);
const SCENARIO_MODES = Object.freeze(['feeLoan', 'zeroInstallment']);
const QUICK_TERM_OPTIONS = Object.freeze([6, 12, 24, 36, 60]);
const MAX_SAFE_DISPLAY_EAR_BPS = 99999999n; // 999,999.99% EAR safe JS Number display cap

const PRESET_SCENARIOS = Object.freeze({
  feeLoanStd: Object.freeze({
    scenarioMode: 'feeLoan',
    loanPrincipal: 10000,
    statedRateBps: 600,
    termMonths: 24,
    upfrontFee: 400,
    forfeitedCashDiscount: 500,
    installmentHandlingFee: 0,
    monthlyFee: 10
  }),
  zeroCashOff: Object.freeze({
    scenarioMode: 'zeroInstallment',
    loanPrincipal: 10000,
    statedRateBps: 0,
    termMonths: 12,
    upfrontFee: 0,
    forfeitedCashDiscount: 500,
    installmentHandlingFee: 0,
    monthlyFee: 0
  }),
  monthlyTrap: Object.freeze({
    scenarioMode: 'feeLoan',
    loanPrincipal: 5000,
    statedRateBps: 0,
    termMonths: 6,
    upfrontFee: 0,
    forfeitedCashDiscount: 0,
    installmentHandlingFee: 0,
    monthlyFee: 25
  }),
  longAutoHome: Object.freeze({
    scenarioMode: 'feeLoan',
    loanPrincipal: 50000,
    statedRateBps: 550,
    termMonths: 120,
    upfrontFee: 1000,
    forfeitedCashDiscount: 0,
    installmentHandlingFee: 0,
    monthlyFee: 15
  })
});

function normalizeAsciiDigits(str) {
  return str.replace(/[０-９]/g, c => String(c.charCodeAt(0) - 65296));
}

function formatBpsCanonical(bps) {
  const n = Math.round(Number(bps));
  const neg = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${neg}${whole}.${String(rem).padStart(2, '0')}`;
}

function formatBpsFocus(bps) {
  const n = Math.round(Number(bps));
  if (n % 100 === 0) return String(n / 100);
  if (n % 10 === 0) return `${Math.floor(n / 100)}.${(n % 100) / 10}`;
  return formatBpsCanonical(n);
}

function parseIntegerStrict(raw, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw < min || raw > max) return { ok: false, value: null };
    return { ok: true, value: raw };
  }
  if (typeof raw !== 'string') return { ok: false, value: null };
  const s = normalizeAsciiDigits(raw.trim());
  if (!/^[0-9]+$/.test(s)) return { ok: false, value: null };
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n < min || n > max) return { ok: false, value: null };
  return { ok: true, value: n };
}

function parseRatePctToBpsStrict(raw, { minBps = 0, maxBps = 6000 } = {}) {
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw < minBps || raw > maxBps) return { ok: false, value: null };
    return { ok: true, value: raw };
  }
  if (typeof raw !== 'string') return { ok: false, value: null };
  const s = normalizeAsciiDigits(raw.trim());
  const m = /^([0-9]+)(?:[.,]([0-9]{1,2}))?$/.exec(s);
  if (!m) return { ok: false, value: null };
  const whole = Number(m[1]);
  if (!Number.isSafeInteger(whole)) return { ok: false, value: null };
  const fracStr = m[2] ? m[2].padEnd(2, '0') : '00';
  const bps = whole * 100 + Number(fracStr);
  if (!Number.isSafeInteger(bps) || bps < minBps || bps > maxBps) {
    return { ok: false, value: null };
  }
  return { ok: true, value: bps };
}

const INT_FIELD_RULES = Object.freeze([
  ['loanPrincipal', 100, 100000000],
  ['termMonths', 1, 360],
  ['upfrontFee', 0, 50000000],
  ['forfeitedCashDiscount', 0, 50000000],
  ['installmentHandlingFee', 0, 50000000],
  ['monthlyFee', 0, 1000000]
]);

function normalizeStateRuntime(raw = {}) {
  const def = PRESET_SCENARIOS.feeLoanStd;
  const pickInt = (v, d) => (typeof v === 'number' && Number.isSafeInteger(v) ? v : d);
  const scenarioMode = SCENARIO_MODES.includes(raw.scenarioMode) ? raw.scenarioMode : def.scenarioMode;
  const currencySymbol = CURRENCY_OPTIONS.includes(raw.currencySymbol) ? raw.currencySymbol : '$';
  let statedRateBps = def.statedRateBps;
  if (typeof raw.statedRateBps === 'number' && Number.isSafeInteger(raw.statedRateBps)) {
    statedRateBps = raw.statedRateBps;
  } else if (typeof raw.statedRatePct === 'string') {
    const p = parseRatePctToBpsStrict(raw.statedRatePct);
    if (p.ok) statedRateBps = p.value;
  }

  return {
    scenarioMode,
    currencySymbol,
    loanPrincipal: pickInt(raw.loanPrincipal, def.loanPrincipal),
    statedRateBps,
    termMonths: pickInt(raw.termMonths, def.termMonths),
    upfrontFee: pickInt(raw.upfrontFee, def.upfrontFee),
    forfeitedCashDiscount: pickInt(raw.forfeitedCashDiscount, def.forfeitedCashDiscount),
    installmentHandlingFee: pickInt(raw.installmentHandlingFee, def.installmentHandlingFee),
    monthlyFee: pickInt(raw.monthlyFee, def.monthlyFee)
  };
}

function validateRawCandidate(raw = {}) {
  const def = PRESET_SCENARIOS.feeLoanStd;
  const scenarioMode = raw.scenarioMode === undefined ? def.scenarioMode : String(raw.scenarioMode);
  if (!SCENARIO_MODES.includes(scenarioMode)) {
    return { ok: false, error: 'scenarioMode', reason: 'invalid-enum', rawValue: raw.scenarioMode, parsed: null };
  }
  const currencySymbol = raw.currencySymbol === undefined ? '$' : String(raw.currencySymbol);
  if (!CURRENCY_OPTIONS.includes(currencySymbol)) {
    return { ok: false, error: 'currencySymbol', reason: 'invalid-currency', rawValue: raw.currencySymbol, parsed: null };
  }

  const parsed = { scenarioMode, currencySymbol };
  for (const [field, min, max] of INT_FIELD_RULES) {
    const hasField = Object.hasOwn(raw, field) && raw[field] !== undefined;
    // Inactive mode upfront fields default cleanly if omitted in partial oracle objects
    let fallbackVal = def[field];
    if (!hasField && scenarioMode === 'zeroInstallment' && field === 'upfrontFee') fallbackVal = 0;
    if (!hasField && scenarioMode === 'feeLoan' && (field === 'forfeitedCashDiscount' || field === 'installmentHandlingFee')) fallbackVal = 0;
    const rawVal = hasField ? raw[field] : fallbackVal;
    const p = parseIntegerStrict(rawVal, { min, max });
    if (!p.ok) {
      return { ok: false, error: field, reason: 'field-range-or-format', rawValue: rawVal, parsed: null };
    }
    parsed[field] = p.value;
  }

  // Validate statedRatePct / statedRateBps
  const hasPct = Object.hasOwn(raw, 'statedRatePct') && raw.statedRatePct !== undefined;
  const hasBps = Object.hasOwn(raw, 'statedRateBps') && raw.statedRateBps !== undefined;
  let rateParsed;
  if (hasPct) {
    rateParsed = parseRatePctToBpsStrict(String(raw.statedRatePct), { minBps: 0, maxBps: 6000 });
  } else if (hasBps) {
    rateParsed = typeof raw.statedRateBps === 'string'
      ? parseRatePctToBpsStrict(raw.statedRateBps, { minBps: 0, maxBps: 6000 })
      : parseRatePctToBpsStrict(raw.statedRateBps, { minBps: 0, maxBps: 6000 });
  } else {
    rateParsed = { ok: true, value: scenarioMode === 'zeroInstallment' ? 0 : def.statedRateBps };
  }
  if (!rateParsed.ok) {
    return {
      ok: false,
      error: 'statedRatePct',
      reason: 'field-range-or-format',
      rawValue: hasPct ? raw.statedRatePct : raw.statedRateBps,
      parsed: null
    };
  }
  parsed.statedRateBps = rateParsed.value;

  // Cross-field Unique Monotone IRR Condition: Day-0 Net Proceeds MUST be strictly positive (>= 1 unit)!
  if (scenarioMode === 'feeLoan') {
    if (parsed.upfrontFee >= parsed.loanPrincipal) {
      return {
        ok: false,
        error: 'upfrontFee',
        reason: 'non-positive-net-proceeds',
        rawValue: raw.upfrontFee,
        parsed: null
      };
    }
  } else {
    if (parsed.forfeitedCashDiscount + parsed.installmentHandlingFee >= parsed.loanPrincipal) {
      const errTarget = parsed.installmentHandlingFee >= parsed.loanPrincipal && parsed.forfeitedCashDiscount === 0
        ? 'installmentHandlingFee'
        : 'forfeitedCashDiscount';
      return {
        ok: false,
        error: errTarget,
        reason: 'non-positive-net-proceeds-installment',
        rawValue: raw[errTarget],
        parsed: null
      };
    }
  }

  return { ok: true, error: null, reason: null, rawValue: null, parsed };
}

function isValidCrossFieldConfig(raw = {}) {
  return validateRawCandidate(raw).ok;
}

function evaluateStrictRaw(raw = {}, options = {}) {
  const check = validateRawCandidate(raw);
  if (!check.ok) {
    return {
      ok: false,
      error: check.error,
      reason: check.reason,
      rawValue: check.rawValue,
      config: raw
    };
  }
  const c = check.parsed;
  const now = options.now instanceof Date ? options.now : new Date();
  const evalRes = kitEngine.evaluate({
    scenarioMode: c.scenarioMode,
    loanPrincipal: String(c.loanPrincipal),
    statedRatePct: formatBpsCanonical(c.statedRateBps),
    termMonths: String(c.termMonths),
    upfrontFee: String(c.upfrontFee),
    forfeitedCashDiscount: String(c.forfeitedCashDiscount),
    installmentHandlingFee: String(c.installmentHandlingFee),
    monthlyFee: String(c.monthlyFee)
  }, {
    evaluationDate: options.evaluationDate ?? DESCRIPTOR.LAW_META.effectiveFrom,
    now
  });

  if (!evalRes.actionsAllowed || !evalRes.snapshot) {
    return {
      ok: false,
      error: evalRes.errorField || (c.scenarioMode === 'zeroInstallment' ? 'forfeitedCashDiscount' : 'upfrontFee'),
      reason: evalRes.reason || 'engine-retracted',
      rawValue: null,
      config: c,
      evalRes
    };
  }

  return { ok: true, error: null, reason: null, config: c, evalRes };
}

function projectAprFromStrict(strict) {
  if (!strict.ok) {
    return {
      ok: false,
      error: strict.error,
      reason: strict.reason,
      rawValue: strict.rawValue,
      config: strict.config
    };
  }

  const o = strict.evalRes.snapshot.outputs;
  const toNum = v => CK.toSafeIntegerOrThrow(v);
  const c = strict.config;

  const netProceedsCents = toNum(o.netProceedsCents);
  const upfrontDeductionCents = toNum(o.upfrontDeductionCents);
  const regPaymentCents = toNum(o.regPaymentCents);
  const finalPaymentCents = toNum(o.finalPaymentCents);
  const periodsActual = toNum(o.periodsActual);
  const statedInterestCents = toNum(o.statedInterestCents);
  const totalMonthlyFeesCents = toNum(o.totalMonthlyFeesCents);
  const totalFeesAndDiscountCents = toNum(o.totalFeesAndDiscountCents);
  const totalPaidCents = toNum(o.totalPaidCents);
  const totalCostCents = toNum(o.totalCostCents);

  const effStatedBps = toNum(o.effStatedBps);
  const monthlyRateMicroPct = toNum(o.monthlyRateMicroPct);
  const trueAprBps = toNum(o.trueAprBps);
  const trueAprMicroPct = toNum(o.trueAprMicroPct);
  const hiddenMarkupBps = toNum(o.hiddenMarkupBps);

  const earDisplayCapped = o.trueEarBps > MAX_SAFE_DISPLAY_EAR_BPS;
  const trueEarBps = earDisplayCapped ? Number(MAX_SAFE_DISPLAY_EAR_BPS) : toNum(o.trueEarBps);
  const trueEarMicroPct = o.trueEarMicroPct > MAX_SAFE_DISPLAY_EAR_BPS * 100n
    ? Number(MAX_SAFE_DISPLAY_EAR_BPS * 100n)
    : toNum(o.trueEarMicroPct);

  return {
    ok: true,
    error: null,
    reason: null,
    config: c,
    netProceedsCents,
    netProceeds: netProceedsCents / 100,
    upfrontDeductionCents,
    upfrontDeduction: upfrontDeductionCents / 100,
    regPaymentCents,
    regPayment: regPaymentCents / 100,
    finalPaymentCents,
    finalPayment: finalPaymentCents / 100,
    periodsActual,
    statedInterestCents,
    statedInterest: statedInterestCents / 100,
    totalMonthlyFeesCents,
    totalMonthlyFees: totalMonthlyFeesCents / 100,
    totalFeesAndDiscountCents,
    totalFeesAndDiscount: totalFeesAndDiscountCents / 100,
    totalPaidCents,
    totalPaid: totalPaidCents / 100,
    totalCostCents,
    totalCost: totalCostCents / 100,
    effStatedBps,
    effStatedPct: effStatedBps / 100,
    monthlyRateMicroPct,
    monthlyRatePct: monthlyRateMicroPct / 10000,
    trueAprBps,
    trueAprPct: trueAprBps / 100,
    trueAprMicroPct,
    trueEarBps,
    trueEarPct: trueEarBps / 100,
    trueEarMicroPct,
    earDisplayCapped,
    trueEarBpsBigInt: o.trueEarBps,
    hiddenMarkupBps,
    hiddenMarkupPct: hiddenMarkupBps / 100
  };
}

function calculateAprLab(raw = {}, options = {}) {
  return projectAprFromStrict(evaluateStrictRaw(raw, options));
}

// Independent BigInt Cashflow NPV sign-bracket verifier over exact period-by-period p09Amortize schedule.
// Proves that at [r* - tol, r* + tol], borrower NPV crosses from <= 0 to >= 0!
function evaluateExactScheduleBorrowerNpv(config, rMonthlyScaled18) {
  const SCALE = 10n ** 18n;
  const c = normalizeStateRuntime(config);
  const effRateBps = c.scenarioMode === 'zeroInstallment' ? 0n : BigInt(c.statedRateBps);
  const netProceedsCents = BigInt(
    c.scenarioMode === 'zeroInstallment'
      ? (c.loanPrincipal - c.forfeitedCashDiscount - c.installmentHandlingFee) * 100
      : (c.loanPrincipal - c.upfrontFee) * 100
  );
  const am = amortModule.evaluate({
    principalMinor: BigInt(c.loanPrincipal) * 100n,
    termMonths: c.termMonths,
    initialRateBps: effRateBps,
    rounding: 'HALF_UP'
  });
  const moFeeCents = BigInt(c.monthlyFee) * 100n;
  const onePlusR = SCALE + rMonthlyScaled18;
  let df = SCALE;
  let pvRepaymentsScaled = 0n;
  const W = 10n ** 12n;
  for (const row of am.value.schedule) {
    df = CK.divRoundBigInt(df * onePlusR, SCALE, 'HALF_EVEN');
    const pay = row.paymentMinor + moFeeCents;
    pvRepaymentsScaled += CK.divRoundBigInt(pay * W * SCALE, df, 'HALF_EVEN');
  }
  return netProceedsCents * W - pvRepaymentsScaled;
}

function detectMatchingPreset(st) {
  for (const [key, p] of Object.entries(PRESET_SCENARIOS)) {
    if (st.scenarioMode !== p.scenarioMode) continue;
    if (st.loanPrincipal !== p.loanPrincipal || st.termMonths !== p.termMonths || st.monthlyFee !== p.monthlyFee) continue;
    if (p.scenarioMode === 'feeLoan') {
      if (st.statedRateBps === p.statedRateBps && st.upfrontFee === p.upfrontFee) return key;
    } else {
      if (st.forfeitedCashDiscount === p.forfeitedCashDiscount && st.installmentHandlingFee === p.installmentHandlingFee) return key;
    }
  }
  return null;
}

// Compact, strictly validated URL hash codec (emitted ONLY when #shareIncludeScenarioBtn opt-in is active).
function encodeScenarioHash(st) {
  const parts = [
    st.scenarioMode,
    String(st.loanPrincipal),
    formatBpsCanonical(st.statedRateBps),
    String(st.termMonths),
    String(st.upfrontFee),
    String(st.forfeitedCashDiscount),
    String(st.installmentHandlingFee),
    String(st.monthlyFee),
    st.currencySymbol || ''
  ];
  return '#s=' + encodeURIComponent(parts.join('|'));
}

function parseScenarioHash(hashStr) {
  if (typeof hashStr !== 'string' || !hashStr.startsWith('#s=')) return null;
  let decoded = '';
  try {
    decoded = decodeURIComponent(hashStr.slice(3));
  } catch {
    return null;
  }
  const parts = decoded.split('|');
  if (parts.length !== 8 && parts.length !== 9) return null;

  const candidate = {
    scenarioMode: parts[0],
    loanPrincipal: parts[1],
    statedRatePct: parts[2],
    termMonths: parts[3],
    upfrontFee: parts[4],
    forfeitedCashDiscount: parts[5],
    installmentHandlingFee: parts[6],
    monthlyFee: parts[7],
    currencySymbol: parts.length === 9 ? parts[8] : '$'
  };

  const checked = validateRawCandidate(candidate);
  if (!checked.ok || !isValidCrossFieldConfig(checked.parsed)) return null;
  return normalizeStateRuntime(checked.parsed);
}

return Object.freeze({
  CALC_META,
  CURRENCY_OPTIONS,
  SCENARIO_MODES,
  QUICK_TERM_OPTIONS,
  PRESET_SCENARIOS,
  formatBpsCanonical,
  formatBpsFocus,
  parseIntegerStrict,
  parseRatePctToBpsStrict,
  normalizeStateRuntime,
  isValidCrossFieldConfig,
  evaluateStrictRaw,
  projectAprFromStrict,
  calculateAprLab,
  evaluateExactScheduleBorrowerNpv,
  detectMatchingPreset,
  encodeScenarioHash,
  parseScenarioHash
});
})();

if (typeof module !== 'undefined') {
  module.exports = AprLabCalc;
}
