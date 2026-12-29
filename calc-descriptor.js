'use strict';
// Auto-generated calculator-kit descriptor payload for classic script & CommonJS adapters.
(function (root) {
  const descriptor = Object.freeze({
  "schemaVersion": "1.0.0",
  "id": "apr-lab",
  "revision": "1.0.0",
  "mode": "production",
  "templates": [
    "B",
    "E"
  ],
  "crossPeriodPolicy": "eventDate",
  "LAW_META": {
    "region": "GLOBAL",
    "jurisdiction": "Global-Universal",
    "taxYear": "2026",
    "effectiveFrom": "2000-01-01",
    "effectiveTo": "2099-12-31",
    "reviewDue": "2099-12-31",
    "authority": "Actuarial IRR, Nominal APR (12 × r_monthly) & Effective Annual Rate ((1 + r_monthly)^12 − 1)",
    "officialUrl": "https://www.consumerfinance.gov/rules-policy/regulations/1026/22/",
    "checkedAt": "2026-12-30",
    "timeZone": "UTC",
    "sources": [
      "Actuarial periodic IRR on penny-conserving borrowing cashflows [+NetProceeds_0, −Payment_1, …, −Payment_N]",
      "US Truth in Lending (Regulation Z, 12 CFR § 1026.22) Nominal APR = 12 × r_monthly",
      "EU Consumer Credit Directive / UK FCA Effective Annual Rate (EAR / TAEG / Effektivzins) = (1 + r_monthly)^12 − 1"
    ],
    "exclusions": [
      "Jurisdiction-specific statutory revolving rate caps (e.g. Brazil rotativo ceiling), tax-deductible mortgage rebates, and variable day-count billing cycle grace periods"
    ],
    "assumptions": [
      "Equal monthly intervals t = 0..N; loan amortization rounded HALF_UP to 1/100 minor units with final payment clearing exact remaining principal; unique monotone root requires NetProceeds_0 > 0 and TotalRepaid >= NetProceeds_0"
    ]
  },
  "ruleSets": [
    {
      "id": "global-apr-lab-v1",
      "from": "2000-01-01",
      "toExclusive": "2100-01-01",
      "paramsRef": "globalV1"
    }
  ],
  "format": {
    "currency": "XTS",
    "moneyDigits": 2,
    "decimal": ".",
    "group": ",",
    "date": "YYYY-MM-DD",
    "rounding": "HALF_UP"
  },
  "inputs": [
    {
      "id": "scenarioMode",
      "type": "enum",
      "options": [
        "feeLoan",
        "zeroInstallment"
      ],
      "default": "feeLoan",
      "privacy": "public",
      "required": true
    },
    {
      "id": "loanPrincipal",
      "type": "integer",
      "min": "100",
      "max": "100000000",
      "default": "10000",
      "allowGrouping": false,
      "privacy": "private",
      "required": true
    },
    {
      "id": "statedRatePct",
      "type": "decimal",
      "scale": 2,
      "min": "0",
      "max": "6000",
      "default": "6.00",
      "allowGrouping": false,
      "privacy": "private",
      "required": true
    },
    {
      "id": "termMonths",
      "type": "integer",
      "min": "1",
      "max": "360",
      "default": "24",
      "allowGrouping": false,
      "privacy": "public",
      "required": true
    },
    {
      "id": "upfrontFee",
      "type": "integer",
      "min": "0",
      "max": "50000000",
      "default": "400",
      "allowGrouping": false,
      "privacy": "private",
      "required": true
    },
    {
      "id": "forfeitedCashDiscount",
      "type": "integer",
      "min": "0",
      "max": "50000000",
      "default": "500",
      "allowGrouping": false,
      "privacy": "private",
      "required": true
    },
    {
      "id": "installmentHandlingFee",
      "type": "integer",
      "min": "0",
      "max": "50000000",
      "default": "0",
      "allowGrouping": false,
      "privacy": "private",
      "required": true
    },
    {
      "id": "monthlyFee",
      "type": "integer",
      "min": "0",
      "max": "1000000",
      "default": "10",
      "allowGrouping": false,
      "privacy": "private",
      "required": true
    }
  ],
  "presets": [
    {
      "id": "fee-loan-origination",
      "kind": "synthetic",
      "values": {
        "scenarioMode": "feeLoan",
        "loanPrincipal": "10000",
        "statedRatePct": "6.00",
        "termMonths": "24",
        "upfrontFee": "400",
        "forfeitedCashDiscount": "500",
        "installmentHandlingFee": "0",
        "monthlyFee": "10"
      }
    },
    {
      "id": "zero-installment-cash-discount",
      "kind": "synthetic",
      "values": {
        "scenarioMode": "zeroInstallment",
        "loanPrincipal": "10000",
        "statedRatePct": "0.00",
        "termMonths": "12",
        "upfrontFee": "0",
        "forfeitedCashDiscount": "500",
        "installmentHandlingFee": "0",
        "monthlyFee": "0"
      }
    },
    {
      "id": "monthly-admin-fee-trap",
      "kind": "synthetic",
      "values": {
        "scenarioMode": "feeLoan",
        "loanPrincipal": "5000",
        "statedRatePct": "0.00",
        "termMonths": "6",
        "upfrontFee": "0",
        "forfeitedCashDiscount": "0",
        "installmentHandlingFee": "0",
        "monthlyFee": "25"
      }
    },
    {
      "id": "auto-home-long-loan",
      "kind": "synthetic",
      "values": {
        "scenarioMode": "feeLoan",
        "loanPrincipal": "50000",
        "statedRatePct": "5.50",
        "termMonths": "120",
        "upfrontFee": "1000",
        "forfeitedCashDiscount": "0",
        "installmentHandlingFee": "0",
        "monthlyFee": "15"
      }
    }
  ],
  "params": {
    "globalV1": {
      "versionTag": "1"
    }
  },
  "modules": [
    {
      "id": "amortMod",
      "module": "finance.amortization",
      "version": "1.0.0"
    },
    {
      "id": "irrMod",
      "module": "finance.irr",
      "version": "1.0.0"
    }
  ],
  "nodes": [
    {
      "id": "isZeroMode",
      "op": "logic.eq",
      "args": [
        "$in.scenarioMode",
        {
          "literal": "zeroInstallment"
        }
      ]
    },
    {
      "id": "effStatedBps",
      "op": "logic.if",
      "args": [
        "$n.isZeroMode",
        {
          "int": "0"
        },
        "$in.statedRatePct"
      ]
    },
    {
      "id": "maxUpfrontUnits",
      "op": "math.sub",
      "args": [
        "$in.loanPrincipal",
        {
          "int": "1"
        }
      ]
    },
    {
      "id": "checkedLoanUpfront",
      "op": "round.clamp",
      "args": [
        "$in.upfrontFee"
      ],
      "hardMin": {
        "int": "0"
      },
      "hardMax": "$n.maxUpfrontUnits",
      "errorField": "upfrontFee"
    },
    {
      "id": "zeroUpfrontRaw",
      "op": "math.add",
      "args": [
        "$in.forfeitedCashDiscount",
        "$in.installmentHandlingFee"
      ]
    },
    {
      "id": "checkedZeroUpfront",
      "op": "round.clamp",
      "args": [
        "$n.zeroUpfrontRaw"
      ],
      "hardMin": {
        "int": "0"
      },
      "hardMax": "$n.maxUpfrontUnits",
      "errorField": "forfeitedCashDiscount"
    },
    {
      "id": "activeUpfrontUnits",
      "op": "logic.if",
      "args": [
        "$n.isZeroMode",
        "$n.checkedZeroUpfront",
        "$n.checkedLoanUpfront"
      ]
    },
    {
      "id": "upfrontDeductionCents",
      "op": "math.mul",
      "args": [
        "$n.activeUpfrontUnits",
        {
          "int": "100"
        }
      ]
    },
    {
      "id": "netProceedsUnits",
      "op": "math.sub",
      "args": [
        "$in.loanPrincipal",
        "$n.activeUpfrontUnits"
      ]
    },
    {
      "id": "netProceedsCents",
      "op": "math.mul",
      "args": [
        "$n.netProceedsUnits",
        {
          "int": "100"
        }
      ]
    },
    {
      "id": "principalCents",
      "op": "math.mul",
      "args": [
        "$in.loanPrincipal",
        {
          "int": "100"
        }
      ]
    },
    {
      "id": "monthlyFeeCents",
      "op": "math.mul",
      "args": [
        "$in.monthlyFee",
        {
          "int": "100"
        }
      ]
    },
    {
      "id": "baseAmort",
      "op": "module.call",
      "moduleRef": "amortMod",
      "bindings": {
        "principalMinor": "$n.principalCents",
        "termMonths": "$in.termMonths",
        "initialRateBps": "$n.effStatedBps"
      }
    },
    {
      "id": "periodsActual",
      "op": "math.add",
      "args": [
        "$n.baseAmort.periodsActual",
        {
          "int": "0"
        }
      ]
    },
    {
      "id": "regPaymentCents",
      "op": "math.add",
      "args": [
        "$n.baseAmort.initialPaymentMinor",
        "$n.monthlyFeeCents"
      ]
    },
    {
      "id": "kTimesBaseInit",
      "op": "math.mul",
      "args": [
        "$n.baseAmort.periodsActual",
        "$n.baseAmort.initialPaymentMinor"
      ]
    },
    {
      "id": "dRemCents",
      "op": "math.sub",
      "args": [
        "$n.baseAmort.totalPaidMinor",
        "$n.kTimesBaseInit"
      ]
    },
    {
      "id": "finalPaymentCents",
      "op": "math.add",
      "args": [
        "$n.regPaymentCents",
        "$n.dRemCents"
      ]
    },
    {
      "id": "totalMonthlyFeesCents",
      "op": "math.mul",
      "args": [
        "$n.baseAmort.periodsActual",
        "$n.monthlyFeeCents"
      ]
    },
    {
      "id": "totalPaidCents",
      "op": "math.add",
      "args": [
        "$n.baseAmort.totalPaidMinor",
        "$n.totalMonthlyFeesCents"
      ]
    },
    {
      "id": "totalCostCents",
      "op": "math.sub",
      "args": [
        "$n.totalPaidCents",
        "$n.netProceedsCents"
      ]
    },
    {
      "id": "statedInterestCents",
      "op": "math.add",
      "args": [
        "$n.baseAmort.totalInterestMinor",
        {
          "int": "0"
        }
      ]
    },
    {
      "id": "totalFeesAndDiscountCents",
      "op": "math.add",
      "args": [
        "$n.upfrontDeductionCents",
        "$n.totalMonthlyFeesCents"
      ]
    },
    {
      "id": "irrSolve",
      "op": "module.call",
      "moduleRef": "irrMod",
      "options": {
        "periodsPerYear": 12,
        "rounding": "HALF_UP"
      },
      "bindings": {
        "netProceedsMinor": "$n.netProceedsCents",
        "periods": "$n.baseAmort.periodsActual",
        "regularPaymentMinor": "$n.regPaymentCents",
        "finalPaymentMinor": "$n.finalPaymentCents"
      }
    },
    {
      "id": "monthlyRateMicroPct",
      "op": "math.add",
      "args": [
        "$n.irrSolve.periodicRateMicroPct",
        {
          "int": "0"
        }
      ]
    },
    {
      "id": "trueAprBps",
      "op": "math.add",
      "args": [
        "$n.irrSolve.nominalAprBps",
        {
          "int": "0"
        }
      ]
    },
    {
      "id": "trueAprMicroPct",
      "op": "math.add",
      "args": [
        "$n.irrSolve.nominalAprMicroPct",
        {
          "int": "0"
        }
      ]
    },
    {
      "id": "trueEarBps",
      "op": "math.add",
      "args": [
        "$n.irrSolve.effectiveAnnualBps",
        {
          "int": "0"
        }
      ]
    },
    {
      "id": "trueEarMicroPct",
      "op": "math.add",
      "args": [
        "$n.irrSolve.effectiveAnnualMicroPct",
        {
          "int": "0"
        }
      ]
    },
    {
      "id": "hiddenMarkupBps",
      "op": "math.sub",
      "args": [
        "$n.trueAprBps",
        "$n.effStatedBps"
      ]
    }
  ],
  "outputs": [
    {
      "id": "netProceedsCents",
      "ref": "$n.netProceedsCents",
      "type": "money"
    },
    {
      "id": "upfrontDeductionCents",
      "ref": "$n.upfrontDeductionCents",
      "type": "money"
    },
    {
      "id": "regPaymentCents",
      "ref": "$n.regPaymentCents",
      "type": "money"
    },
    {
      "id": "finalPaymentCents",
      "ref": "$n.finalPaymentCents",
      "type": "money"
    },
    {
      "id": "periodsActual",
      "ref": "$n.periodsActual",
      "type": "integer"
    },
    {
      "id": "statedInterestCents",
      "ref": "$n.statedInterestCents",
      "type": "money"
    },
    {
      "id": "totalMonthlyFeesCents",
      "ref": "$n.totalMonthlyFeesCents",
      "type": "money"
    },
    {
      "id": "totalFeesAndDiscountCents",
      "ref": "$n.totalFeesAndDiscountCents",
      "type": "money"
    },
    {
      "id": "totalPaidCents",
      "ref": "$n.totalPaidCents",
      "type": "money"
    },
    {
      "id": "totalCostCents",
      "ref": "$n.totalCostCents",
      "type": "money"
    },
    {
      "id": "effStatedBps",
      "ref": "$n.effStatedBps",
      "type": "decimal",
      "scale": 2,
      "unit": "%"
    },
    {
      "id": "monthlyRateMicroPct",
      "ref": "$n.monthlyRateMicroPct",
      "type": "decimal",
      "scale": 4,
      "unit": "%"
    },
    {
      "id": "trueAprBps",
      "ref": "$n.trueAprBps",
      "type": "decimal",
      "scale": 2,
      "unit": "%"
    },
    {
      "id": "trueAprMicroPct",
      "ref": "$n.trueAprMicroPct",
      "type": "decimal",
      "scale": 4,
      "unit": "%"
    },
    {
      "id": "trueEarBps",
      "ref": "$n.trueEarBps",
      "type": "decimal",
      "scale": 2,
      "unit": "%"
    },
    {
      "id": "trueEarMicroPct",
      "ref": "$n.trueEarMicroPct",
      "type": "decimal",
      "scale": 4,
      "unit": "%"
    },
    {
      "id": "hiddenMarkupBps",
      "ref": "$n.hiddenMarkupBps",
      "type": "decimal",
      "scale": 2,
      "unit": "%"
    }
  ],
  "layout": {
    "blocks": [
      {
        "type": "header"
      },
      {
        "type": "quickInputs"
      },
      {
        "type": "kpi",
        "refs": [
          "trueAprBps",
          "trueEarBps",
          "hiddenMarkupBps",
          "totalCostCents"
        ]
      },
      {
        "type": "breakdown"
      },
      {
        "type": "actions"
      },
      {
        "type": "sources"
      }
    ],
    "mobileTabs": [
      "input",
      "result",
      "detail"
    ]
  },
  "privacy": {
    "storage": "optIn",
    "share": "none",
    "shareFields": [],
    "allowSensitiveShare": false
  },
  "oracles": {
    "manifest": "tools/oracles/index.json",
    "required": [
      "APR-O1-PURE-ZERO-FEE-12PCT-12M",
      "APR-O2-ZERO-RATE-ZERO-FEE-EXACT",
      "APR-O3-ZERO-INSTALLMENT-VS-5PCT-CASH-DISCOUNT",
      "APR-O4-UPFRONT-ORIGINATION-FEE-SHOCK",
      "APR-O5-MONTHLY-ADMIN-FEE-SHOCK",
      "APR-O6-SINGLE-MONTH-CLOSED-FORM-2PCT",
      "APR-O7-LONG-TERM-120M-COMBO-FEE-LOAN",
      "APR-O8-ZERO-INSTALLMENT-COMBO-DISCOUNT-AND-FEES",
      "APR-O9-EXTREME-SHORT-TERM-330419-EAR",
      "APR-O10-NEAR-HALFWAY-272772-EAR",
      "APR-O11-300M-DYADIC-TAIL-204112-APR"
    ]
  },
  "acceptance": {
    "capabilities": [
      "amount",
      "boundary",
      "field"
    ],
    "print": true,
    "offline": true
  }
});
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = descriptor;
  } else {
    root.CalculatorDescriptor = descriptor;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this));
