'use strict';

(() => {
const isNodeCjs = typeof module !== 'undefined' && typeof require === 'function';
const aprCalcMod = isNodeCjs
  ? require('./calc.js')
  : (typeof AprLabCalc !== 'undefined' ? AprLabCalc : null);

if (!aprCalcMod) {
  throw new Error('AprLabCalc (calc.js) must be loaded before app.js');
}

const {
  CURRENCY_OPTIONS,
  SCENARIO_MODES,
  PRESET_SCENARIOS,
  formatBpsCanonical,
  formatBpsFocus,
  parseIntegerStrict,
  parseRatePctToBpsStrict,
  normalizeStateRuntime,
  isValidCrossFieldConfig,
  evaluateStrictRaw,
  projectAprFromStrict,
  detectMatchingPreset,
  encodeScenarioHash,
  parseScenarioHash
} = aprCalcMod;

if (typeof document !== 'undefined') {
  const el = id => document.getElementById(id);

  const stateSchema = CalculatorKit.createStrictStateSchema({
    scenarioMode: { type: 'enum', options: [...SCENARIO_MODES], default: 'feeLoan' },
    currencySymbol: { type: 'enum', options: [...CURRENCY_OPTIONS], default: '$', optionalInV1: true },
    loanPrincipal: { type: 'int', min: 100, max: 100000000, default: 10000, v2String: true },
    statedRateBps: { type: 'int', min: 0, max: 6000, default: 600, v2String: false },
    termMonths: { type: 'int', min: 1, max: 360, default: 24, v2String: false },
    upfrontFee: { type: 'int', min: 0, max: 50000000, default: 400, v2String: true },
    forfeitedCashDiscount: { type: 'int', min: 0, max: 50000000, default: 500, v2String: true, optionalInV1: true },
    installmentHandlingFee: { type: 'int', min: 0, max: 50000000, default: 0, v2String: true, optionalInV1: true },
    monthlyFee: { type: 'int', min: 0, max: 1000000, default: 10, v2String: true }
  }, {
    normalizeState: normalizeStateRuntime,
    crossCheck: isValidCrossFieldConfig
  });

  const fmtNumFromMag = (roundedMag, decimals = 2) =>
    (roundedMag / (10 ** decimals)).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  const fmtNum = (n, decimals = 2) =>
    fmtNumFromMag(Math.round(Math.abs(n) * (10 ** decimals)), decimals);
  const fmtMoney = (n, sym = '$', decimals = 2) => {
    const mag = Math.round(Math.abs(n) * (10 ** decimals));
    const neg = n < 0 && mag > 0 ? '−' : '';
    return `${neg}${sym}${fmtNumFromMag(mag, decimals)}`;
  };
  const fmtPct = (n, decimals = 2) => `${fmtNum(n, decimals)}%`;
  const fmtSignedPct = (n, decimals = 2) => {
    const mag = Math.round(Math.abs(n) * (10 ** decimals));
    if (mag === 0) return fmtPct(0, decimals);
    return `${n > 0 ? '+' : '−'}${fmtNumFromMag(mag, decimals)}%`;
  };

  const PRESET_BTN_MAP = [
    ['feeLoanStd', 'presetFeeLoanBtn'],
    ['zeroCashOff', 'presetZeroCashBtn'],
    ['monthlyTrap', 'presetMonthlyTrapBtn'],
    ['longAutoHome', 'presetLongLoanBtn']
  ];

  const DOM_ID_BY_FIELD = {
    loanPrincipal: 'loanPrincipal',
    statedRatePct: 'statedRatePct',
    statedRateBps: 'statedRatePct',
    termMonths: 'termMonths',
    upfrontFee: 'upfrontFee',
    forfeitedCashDiscount: 'forfeitedCashDiscount',
    installmentHandlingFee: 'installmentHandlingFee',
    monthlyFee: 'monthlyFee'
  };

  const workbench = CalculatorKit.mountCalculatorWorkbench({
    appId: 'apr-lab',
    release: typeof RELEASE === 'string' ? RELEASE : '',
    messages,
    matchLanguage,
    detectLanguage,
    stateSchema,
    normalizeState: normalizeStateRuntime,
    parseHashState: () => parseScenarioHash(location.hash),
    inputs: [
      {
        id: 'loanPrincipal', field: 'loanPrincipal',
        parse: raw => parseIntegerStrict(raw, { min: 100, max: 100000000 }),
        stepDownId: 'principalDown', stepUpId: 'principalUp',
        stepDelta: 500, stepMin: 100, stepMax: 100000000
      },
      {
        id: 'termMonths', field: 'termMonths',
        parse: raw => parseIntegerStrict(raw, { min: 1, max: 360 }),
        stepDownId: 'termDown', stepUpId: 'termUp',
        stepDelta: 1, stepMin: 1, stepMax: 360
      },
      {
        id: 'statedRatePct', field: 'statedRateBps',
        parse: raw => parseRatePctToBpsStrict(raw, { minBps: 0, maxBps: 6000 }),
        formatDisplay: bps => formatBpsCanonical(bps),
        formatFocus: bps => formatBpsFocus(bps),
        stepDownId: 'rateDown', stepUpId: 'rateUp',
        stepDelta: 25, stepMin: 0, stepMax: 6000
      },
      {
        id: 'upfrontFee', field: 'upfrontFee',
        parse: raw => parseIntegerStrict(raw, { min: 0, max: 50000000 }),
        stepDownId: 'upfrontDown', stepUpId: 'upfrontUp',
        stepDelta: 50, stepMin: 0, stepMax: st => Math.max(0, st.loanPrincipal - 1)
      },
      {
        id: 'forfeitedCashDiscount', field: 'forfeitedCashDiscount',
        parse: raw => parseIntegerStrict(raw, { min: 0, max: 50000000 }),
        stepDownId: 'discountDown', stepUpId: 'discountUp',
        stepDelta: 50, stepMin: 0, stepMax: st => Math.max(0, st.loanPrincipal - st.installmentHandlingFee - 1)
      },
      {
        id: 'installmentHandlingFee', field: 'installmentHandlingFee',
        parse: raw => parseIntegerStrict(raw, { min: 0, max: 50000000 }),
        stepDownId: 'handlingDown', stepUpId: 'handlingUp',
        stepDelta: 25, stepMin: 0, stepMax: st => Math.max(0, st.loanPrincipal - st.forfeitedCashDiscount - 1)
      },
      {
        id: 'monthlyFee', field: 'monthlyFee',
        parse: raw => parseIntegerStrict(raw, { min: 0, max: 1000000 }),
        stepDownId: 'monthlyFeeDown', stepUpId: 'monthlyFeeUp',
        stepDelta: 5, stepMin: 0, stepMax: 1000000
      }
    ],
    segmented: [
      {
        selector: '[data-scenario-mode]',
        datasetKey: 'scenarioMode',
        field: 'scenarioMode',
        clearDraftsOnSelect: ['statedRateBps', 'upfrontFee', 'forfeitedCashDiscount', 'installmentHandlingFee']
      }
    ],
    presets: [
      {
        selector: '[data-quick-term]',
        datasetKey: 'quickTerm',
        field: 'termMonths',
        ariaMode: 'pressed'
      }
    ],
    renderView({ state, drafts, hasDraftError, t }) {
      const isZeroMode = state.scenarioMode === 'zeroInstallment';
      el('feeLoanFields').hidden = isZeroMode;
      el('zeroInstallmentFields').hidden = !isZeroMode;

      const principalLabel = el('principalFieldLabel');
      if (principalLabel) {
        principalLabel.dataset.text = isZeroMode ? 'stickerPriceLabel' : 'loanPrincipalLabel';
        principalLabel.textContent = isZeroMode ? t.stickerPriceLabel : t.loanPrincipalLabel;
      }

      const matchedPreset = hasDraftError ? null : detectMatchingPreset(state);
      for (const [key, btnId] of PRESET_BTN_MAP) {
        const btn = el(btnId);
        if (btn) btn.setAttribute('aria-pressed', String(matchedPreset === key));
      }

      const curSelect = el('currencySelect');
      if (curSelect) {
        curSelect.value = state.currencySymbol;
        if (t.currencyAria) curSelect.setAttribute('aria-label', t.currencyAria);
      }

      el('upfrontFee').dataset.max = String(Math.max(0, Math.min(50000000, state.loanPrincipal - 1)));
      el('forfeitedCashDiscount').dataset.max = String(Math.max(0, Math.min(50000000, state.loanPrincipal - state.installmentHandlingFee - 1)));
      el('installmentHandlingFee').dataset.max = String(Math.max(0, Math.min(50000000, state.loanPrincipal - state.forfeitedCashDiscount - 1)));

      // Combine validated state with any active unvalidated drafts so error retraction identifies the active field
      const candidate = { ...state };
      for (const [k, raw] of Object.entries(drafts)) {
        const cleanRaw = raw === '__BAD_INPUT__' ? '' : raw;
        if (k === 'statedRateBps') {
          candidate.statedRatePct = cleanRaw;
          delete candidate.statedRateBps;
        } else {
          candidate[k] = cleanRaw;
        }
      }

      const strict = evaluateStrictRaw(candidate);
      const res = projectAprFromStrict(strict);

      const previousInvalid = document.querySelector('input[aria-invalid]');
      if (previousInvalid) {
        previousInvalid.removeAttribute('aria-invalid');
        previousInvalid.removeAttribute('aria-describedby');
      }
      const existingErr = el('fieldError');

      const pill = el('statusPill');
      const auditBadge = el('auditBadge');
      const banner = el('insightBanner');

      if (!res.ok || !strict.ok) {
        const domId = DOM_ID_BY_FIELD[res.error] || res.error;
        const badInput = domId ? el(domId) : null;
        const minAttr = badInput?.dataset.min || '0';
        const maxAttr = badInput?.dataset.max || '';

        let errMsg;
        if (res.reason === 'non-positive-net-proceeds' || res.reason === 'non-positive-net-proceeds-installment') {
          errMsg = isZeroMode ? t.invalidInstallmentProceeds : t.invalidNetProceeds;
        } else if (domId === 'statedRatePct') {
          errMsg = t.invalidRateFmt.replaceAll('{min}', minAttr).replaceAll('{max}', maxAttr);
        } else {
          errMsg = t.invalidWholeFmt.replaceAll('{min}', minAttr).replaceAll('{max}', maxAttr);
        }

        if (badInput) {
          const errorNode = existingErr || document.createElement('small');
          errorNode.id = 'fieldError';
          errorNode.className = 'field-error';
          errorNode.setAttribute('role', 'alert');
          errorNode.textContent = errMsg;
          badInput.closest('.field').append(errorNode);
          badInput.setAttribute('aria-invalid', 'true');
          badInput.setAttribute('aria-describedby', errorNode.id);
        } else if (existingErr) {
          existingErr.remove();
        }

        for (const id of [
          'trueAprOut', 'earInlineOut', 'barStatedVal', 'barAprVal', 'barEarVal',
          'kpiNetProceedsOut', 'kpiMonthlyPayOut', 'kpiMarkupOut', 'kpiTotalCostOut',
          'auditRegPayOut', 'auditFinalPayOut', 'auditCostSplitOut', 'auditTotalPaidOut'
        ]) {
          const node = el(id);
          if (node) node.textContent = '—';
        }
        // Reset ALL visual comparison bar widths on retraction (P2-02)
        el('barStatedFill').style.width = '0%';
        el('barAprFill').style.width = '0%';
        el('barEarFill').style.width = '0%';

        pill.dataset.status = 'warn';
        pill.textContent = t.statusPaused;
        auditBadge.dataset.status = 'warn';
        auditBadge.textContent = t.statusPaused;
        banner.dataset.tone = 'warn';
        banner.textContent = errMsg;
        return { actionsAllowed: false, snapshot: null };
      }

      if (existingErr) existingErr.remove();
      const snap = strict.evalRes.snapshot;
      const traceNode = el('traceRuleVal');
      if (traceNode && snap) {
        traceNode.textContent = `${snap.ruleSetId} · ${snap.evaluationDate}`;
      }

      const sym = state.currencySymbol;
      const earStr = res.earDisplayCapped ? '>999,999.99%' : fmtPct(res.trueEarPct, 2);

      el('trueAprOut').textContent = fmtPct(res.trueAprPct, 2);
      el('earInlineOut').textContent = t.earInlineFmt
        .replaceAll('{ear}', earStr)
        .replaceAll('{rm}', fmtPct(res.monthlyRatePct, 4));

      // Visual comparison bars scaled relative to maximum rate among Stated, True APR, and Effective EAR
      const maxRate = Math.max(res.effStatedPct, res.trueAprPct, res.trueEarPct, 0.01);
      const statedWidth = res.totalCostCents === 0 && res.effStatedBps === 0
        ? 0
        : Math.min(100, (res.effStatedPct / maxRate) * 100);
      const aprWidth = res.trueAprBps === 0 ? 0 : Math.min(100, (res.trueAprPct / maxRate) * 100);
      const earWidth = res.trueEarBps === 0 ? 0 : Math.min(100, (res.trueEarPct / maxRate) * 100);

      el('barStatedFill').style.width = `${statedWidth.toFixed(1)}%`;
      el('barAprFill').style.width = `${aprWidth.toFixed(1)}%`;
      el('barEarFill').style.width = `${earWidth.toFixed(1)}%`;

      el('barStatedVal').textContent = fmtPct(res.effStatedPct, 2);
      el('barAprVal').textContent = fmtPct(res.trueAprPct, 2);
      el('barEarVal').textContent = earStr;

      // Status pill
      if (res.totalCostCents === 0) {
        pill.dataset.status = 'ok';
        pill.textContent = t.statusZeroCost;
      } else if (res.hiddenMarkupBps > 0) {
        pill.dataset.status = res.hiddenMarkupBps >= 200 ? 'warn' : 'ok';
        pill.textContent = t.statusMarkupFmt.replaceAll('{markup}', fmtSignedPct(res.hiddenMarkupPct, 2));
      } else {
        pill.dataset.status = 'ok';
        pill.textContent = t.statusNoFeeParity;
      }

      // 4 Hero KPI cells
      el('kpiNetProceedsOut').textContent = fmtMoney(res.netProceeds, sym, 2);
      el('kpiMonthlyPayOut').textContent = `${fmtMoney(res.regPayment, sym, 2)} / ${t.monthShort}`;
      const kpiMarkup = el('kpiMarkupOut');
      kpiMarkup.textContent = fmtSignedPct(res.hiddenMarkupPct, 2);
      kpiMarkup.classList.toggle('warn-text', res.hiddenMarkupBps >= 200);
      kpiMarkup.classList.toggle('accent-text', res.hiddenMarkupBps < 200);
      el('kpiTotalCostOut').textContent = fmtMoney(res.totalCost, sym, 2);

      // Insight banner
      if (res.totalCostCents === 0) {
        banner.dataset.tone = 'neutral';
        banner.textContent = t.insightZeroCostFmt
          .replaceAll('{proceeds}', fmtMoney(res.netProceeds, sym, 0))
          .replaceAll('{months}', String(res.periodsActual));
      } else if (isZeroMode) {
        banner.dataset.tone = res.trueAprBps >= 800 ? 'warn' : 'ok';
        banner.textContent = t.insightZeroInstallFmt
          .replaceAll('{upfront}', fmtMoney(res.upfrontDeduction, sym, 0))
          .replaceAll('{sticker}', fmtMoney(state.loanPrincipal, sym, 0))
          .replaceAll('{proceeds}', fmtMoney(res.netProceeds, sym, 0))
          .replaceAll('{apr}', fmtPct(res.trueAprPct, 2))
          .replaceAll('{ear}', earStr);
      } else if (res.totalFeesAndDiscountCents === 0 && res.hiddenMarkupBps === 0) {
        banner.dataset.tone = 'ok';
        banner.textContent = t.insightPureLoanFmt
          .replaceAll('{stated}', fmtPct(res.effStatedPct, 2))
          .replaceAll('{ear}', earStr);
      } else if (res.totalFeesAndDiscountCents === 0) {
        banner.dataset.tone = 'ok';
        banner.textContent = t.insightRoundingDriftFmt
          .replaceAll('{stated}', fmtPct(res.effStatedPct, 2))
          .replaceAll('{apr}', fmtPct(res.trueAprPct, 2))
          .replaceAll('{ear}', earStr);
      } else {
        banner.dataset.tone = res.hiddenMarkupBps >= 200 ? 'warn' : 'ok';
        banner.textContent = t.insightFeeLoanFmt
          .replaceAll('{fees}', fmtMoney(res.totalFeesAndDiscount, sym, 0))
          .replaceAll('{stated}', fmtPct(res.effStatedPct, 2))
          .replaceAll('{apr}', fmtPct(res.trueAprPct, 2))
          .replaceAll('{ear}', earStr);
      }

      // Cashflow Audit Card
      auditBadge.dataset.status = 'ok';
      auditBadge.textContent = t.auditBadgeFmt.replaceAll('{months}', String(res.periodsActual));

      if (res.periodsActual === 1) {
        el('auditRegPayOut').textContent = '—';
      } else {
        el('auditRegPayOut').textContent = `${fmtMoney(res.regPayment, sym, 2)} × ${res.periodsActual - 1}`;
      }
      el('auditFinalPayOut').textContent = t.auditFinalFmt
        .replaceAll('{pay}', fmtMoney(res.finalPayment, sym, 2))
        .replaceAll('{mo}', String(res.periodsActual));
      el('auditCostSplitOut').textContent = t.auditSplitFmt
        .replaceAll('{int}', fmtMoney(res.statedInterest, sym, 2))
        .replaceAll('{fees}', fmtMoney(res.totalFeesAndDiscount, sym, 2));
      el('auditTotalPaidOut').textContent = fmtMoney(res.totalPaid, sym, 2);

      return { ...res, actionsAllowed: true, snapshot: snap };
    },
    buildSharePayload({ evalResult: res, state, t, includePrivateScenario, isShareAction }) {
      const isHttp = typeof location !== 'undefined' && /^https?:$/.test(location.protocol);
      const baseUrl = isHttp ? location.origin + location.pathname : '';

      // P1-01 Strict Default-Deny Privacy on Share: without explicit opt-in, Share NEVER leaks loan/fee/APR figures or #s=...
      if (isShareAction && !includePrivateScenario) {
        const pubText = t.sharePublicText;
        const copyText = baseUrl ? `${pubText}\n${baseUrl}` : pubText;
        return {
          title: document.title,
          text: pubText,
          url: baseUrl,
          copyText,
          copiedMessage: t.shareCopied
        };
      }

      const sym = state.currencySymbol;
      const modeName = state.scenarioMode === 'zeroInstallment' ? t.modeZeroInstallment : t.modeFeeLoan;
      const earStr = res.earDisplayCapped ? '>999,999.99%' : fmtPct(res.trueEarPct, 2);
      const summary = t.summaryTemplate
        .replaceAll('{mode}', modeName)
        .replaceAll('{principal}', fmtMoney(state.loanPrincipal, sym, 0))
        .replaceAll('{proceeds}', fmtMoney(res.netProceeds, sym, 2))
        .replaceAll('{months}', String(res.periodsActual))
        .replaceAll('{stated}', fmtPct(res.effStatedPct, 2))
        .replaceAll('{apr}', fmtPct(res.trueAprPct, 2))
        .replaceAll('{ear}', earStr)
        .replaceAll('{markup}', fmtSignedPct(res.hiddenMarkupPct, 2))
        .replaceAll('{monthlyPay}', fmtMoney(res.regPayment, sym, 2))
        .replaceAll('{finalPay}', fmtMoney(res.finalPayment, sym, 2))
        .replaceAll('{totalPaid}', fmtMoney(res.totalPaid, sym, 2))
        .replaceAll('{totalCost}', fmtMoney(res.totalCost, sym, 2));

      const shareUrl = isHttp && includePrivateScenario ? baseUrl + encodeScenarioHash(state) : '';
      const bodyWithDisclaimer = `${summary}\n${t.disclaimerShort}`;
      const copyText = shareUrl ? `${bodyWithDisclaimer}\n${shareUrl}` : bodyWithDisclaimer;

      return {
        title: document.title,
        text: bodyWithDisclaimer,
        url: shareUrl,
        copyText,
        copiedMessage: t.copied
      };
    },
    buildCsvRows({ evalResult: res, state, t }) {
      const unitLabel = state.currencySymbol || 'currency';
      const isZeroMode = state.scenarioMode === 'zeroInstallment';
      const rows = [
        [{ kind: 'text', value: t.csvColItem }, { kind: 'text', value: t.csvColValue }, { kind: 'text', value: t.csvColUnit }],
        [{ kind: 'text', value: t.modeCurrencyLabel }, { kind: 'text', value: state.scenarioMode }, { kind: 'text', value: 'mode' }],
        [{ kind: 'text', value: isZeroMode ? t.stickerPriceLabel : t.loanPrincipalLabel }, { kind: 'validated-number', minor: BigInt(state.loanPrincipal) * 100n, digits: 2 }, { kind: 'text', value: unitLabel }],
        [{ kind: 'text', value: t.termMonthsLabel }, { kind: 'validated-number', minor: BigInt(res.periodsActual), digits: 0 }, { kind: 'text', value: 'months' }],
        [{ kind: 'text', value: t.statedRateLabel }, { kind: 'validated-number', minor: BigInt(res.effStatedBps), digits: 2 }, { kind: 'text', value: '%' }]
      ];
      if (isZeroMode) {
        rows.push([{ kind: 'text', value: t.cashDiscountLabel }, { kind: 'validated-number', minor: BigInt(state.forfeitedCashDiscount) * 100n, digits: 2 }, { kind: 'text', value: unitLabel }]);
        rows.push([{ kind: 'text', value: t.handlingFeeLabel }, { kind: 'validated-number', minor: BigInt(state.installmentHandlingFee) * 100n, digits: 2 }, { kind: 'text', value: unitLabel }]);
      } else {
        rows.push([{ kind: 'text', value: t.upfrontFeeLabel }, { kind: 'validated-number', minor: BigInt(state.upfrontFee) * 100n, digits: 2 }, { kind: 'text', value: unitLabel }]);
      }
      rows.push(
        [{ kind: 'text', value: t.monthlyFeeLabel }, { kind: 'validated-number', minor: BigInt(state.monthlyFee) * 100n, digits: 2 }, { kind: 'text', value: `${unitLabel}/month` }],
        [{ kind: 'text', value: t.kpiNetProceedsLabel }, { kind: 'validated-number', minor: BigInt(res.netProceedsCents), digits: 2 }, { kind: 'text', value: unitLabel }],
        [{ kind: 'text', value: t.auditRegPayLabel }, { kind: 'validated-number', minor: BigInt(res.regPaymentCents), digits: 2 }, { kind: 'text', value: `${unitLabel}/month` }],
        [{ kind: 'text', value: t.auditFinalPayLabel }, { kind: 'validated-number', minor: BigInt(res.finalPaymentCents), digits: 2 }, { kind: 'text', value: unitLabel }],
        [{ kind: 'text', value: t.auditTotalPaidLabel }, { kind: 'validated-number', minor: BigInt(res.totalPaidCents), digits: 2 }, { kind: 'text', value: unitLabel }],
        [{ kind: 'text', value: t.kpiTotalCostLabel }, { kind: 'validated-number', minor: BigInt(res.totalCostCents), digits: 2 }, { kind: 'text', value: unitLabel }],
        [{ kind: 'text', value: t.heroLabel }, { kind: 'validated-number', minor: BigInt(res.trueAprBps), digits: 2 }, { kind: 'text', value: '%' }],
        [{ kind: 'text', value: t.barEarLabel }, { kind: 'validated-number', minor: res.trueEarBpsBigInt, digits: 2 }, { kind: 'text', value: '%' }],
        [{ kind: 'text', value: t.kpiMarkupLabel }, { kind: 'validated-number', minor: BigInt(res.hiddenMarkupBps), digits: 2 }, { kind: 'text', value: '%' }]
      );
      return rows;
    }
  });

  for (const [key, btnId] of PRESET_BTN_MAP) {
    const btn = el(btnId);
    if (!btn) continue;
    btn.onclick = () => {
      const preset = PRESET_SCENARIOS[key];
      if (!preset) return;
      const curSym = workbench.getState().currencySymbol;
      workbench.applyExternalState(
        { ...preset, currencySymbol: curSym },
        { persist: true, pushToHistory: true, historyLabel: `preset-${key}` }
      );
    };
  }

  const currencySelect = el('currencySelect');
  if (currencySelect) {
    currencySelect.onchange = () => {
      const val = CURRENCY_OPTIONS.includes(currencySelect.value) ? currencySelect.value : '$';
      workbench.applyMutation({ patch: { currencySymbol: val } });
    };
  }

  globalThis.webAppCanReload = () => Object.keys(workbench.getDrafts()).length === 0;
}

if (typeof module !== 'undefined') {
  module.exports = aprCalcMod;
}
})();
