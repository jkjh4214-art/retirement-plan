/* ==========================================================================
   퇴직플랜 RetirementPlan — engine.js
   퇴직급여 실수령액 · 퇴직소득세 · IRP 연금수령 절세 계산 엔진 (의존성 없음)

   근거 (2026-12-18 확인, 국가법령정보센터 원문):
   - 소득세법 [시행 2026. 7. 1.] [법률 제21221호, 2025. 12. 23., 일부개정]
     · 제22조 제3항·제4항 — 퇴직소득금액, 임원 퇴직소득 한도(2012~2019 3배 / 2020~ 2배)
     · 제48조 제1항 — 근속연수공제·환산급여·환산급여공제 (근속연수 1년 미만은 1년으로)
     · 제55조 제2항 — 퇴직소득 산출세액 = (과세표준 × 기본세율) ÷ 12 × 근속연수
     · 제129조 제1항 제5호의3 — 이연퇴직소득 연금수령 원천징수세율
       (연금 실제 수령연차 10년 이하 70% / 10년 초과 20년 이하 60% / 20년 초과 50%,
        60%·50%는 2026. 1. 1. 이후 연금수령분부터)
   - 소득세법 시행령 [시행 2026. 12. 3.] [대통령령 제36878호]
     · 제40조의2 제3항 제3호 — 연금수령한도 = 연금계좌 평가액 ÷ (11 - 연금수령연차) × 120/100
     · 제40조의2 제4항 — 연금수령연차는 최초로 연금수령할 수 있는 날이 속하는 과세기간이 기산연차,
       11년 이상이면 계산식 미적용 (2013. 3. 1. 전 가입 계좌는 기산연차 6년차)
     · 제40조의2 제5항 — 한도 초과 인출분은 연금외수령으로 본다
     · 제187조의3 — 연금 실제 수령연차 (연금을 실제로 받은 과세기간만 누적)
   - 근로자퇴직급여 보장법 [시행 2026. 9. 18.] [법률 제21475호]
     · 제9조 제2항 — 퇴직금은 개인형퇴직연금제도 계정으로 이전하여 지급
     · 시행령 제9조 제3호 — 급여가 300만 원 이하인 경우는 예외
   - 소득세법 제48조·제55조의 공제표·기본세율표: 국세청 「퇴직소득세 계산방법」 (2026-12-18 확인)

   ※ 이 계산기는 IRP에 이전한 퇴직급여(이연퇴직소득)만 계산합니다.
     IRP 개인납입분·운용수익은 연금소득세(3.3~5.5%) 또는 기타소득세 16.5%로 따로 과세됩니다.
   ========================================================================== */
(function (root) {
  'use strict';

  var RULES = {
    // 소득세법 제48조 제1항 제1호 — 근속연수공제 (2023. 1. 1. 이후 개정)
    serviceDeduction: [
      { upTo: 5,  base: 0,         per: 1000000, from: 0 },
      { upTo: 10, base: 5000000,   per: 2000000, from: 5 },
      { upTo: 20, base: 15000000,  per: 2500000, from: 10 },
      { upTo: Infinity, base: 40000000, per: 3000000, from: 20 }
    ],
    // 소득세법 제48조 제1항 제2호 — 환산급여공제
    convertedDeduction: [
      { upTo: 8000000,    base: 0,          perNum: 100, perDen: 100, from: 0 },
      { upTo: 70000000,   base: 8000000,    perNum: 60, perDen: 100, from: 8000000 },
      { upTo: 100000000,  base: 45200000,   perNum: 55, perDen: 100, from: 70000000 },
      { upTo: 300000000,  base: 61700000,   perNum: 45, perDen: 100, from: 100000000 },
      { upTo: Infinity,   base: 151700000,  perNum: 35, perDen: 100, from: 300000000 }
    ],
    // 소득세법 제55조 제1항 — 기본세율 (2023년 이후 8단계)
    basicRate: [
      { upTo: 14000000,   rate: 6,  progressive: 0 },
      { upTo: 50000000,   rate: 15, progressive: 1260000 },
      { upTo: 88000000,   rate: 24, progressive: 5760000 },
      { upTo: 150000000,  rate: 35, progressive: 15440000 },
      { upTo: 300000000,  rate: 38, progressive: 19940000 },
      { upTo: 500000000,  rate: 40, progressive: 25940000 },
      { upTo: 1000000000, rate: 42, progressive: 35940000 },
      { upTo: Infinity,   rate: 45, progressive: 65940000 }
    ],
    localTaxRate: 0.1,          // 지방소득세 = 소득세액 × 10%
    // 소득세법 제129조 제1항 제5호의3 — 이연퇴직소득 연금수령 과세비율
    irpTaxRatio: [
      { upTo: 10, ratioNum: 70, ratioDen: 100 },   // 30% 감면
      { upTo: 20, ratioNum: 60, ratioDen: 100 },   // 40% 감면 (2026.1.1 이후 수령분)
      { upTo: Infinity, ratioNum: 50, ratioDen: 100 } // 50% 감면 (2026.1.1 이후 수령분)
    ],
    irpTransferThreshold: 3000000, // 시행령 제9조 제3호 — 300만 원 이하 예외
    limitDivisorBase: 11,          // 시행령 제40조의2 제3항 제3호
    limitRateNum: 120,
    limitRateDen: 100,
    limitYears: 10,                // 11년차 이상은 한도 계산식 미적용
    startAge: 55,                  // 시행령 제40조의2 제3항 제1호
    minJoinYears: 5                // 시행령 제40조의2 제3항 제2호 (이연퇴직소득은 예외)
  };

  function num(v, d) {
    if (v === '' || v === null || v === undefined) return d || 0;
    var n = Number(v);
    return isFinite(n) ? n : (d || 0);
  }
  function intFloor(v) { return Math.floor(v + 1e-9); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* 근속연수 — 소득세법 제48조 제1항: 1년 미만의 기간이 있는 경우 1년으로 본다 */
  function serviceYears(years, months) {
    var y = Math.max(0, Math.floor(num(years, 0)));
    var m = Math.max(0, Math.floor(num(months, 0)));
    m = Math.min(m, 11);                       // 12개월 이상은 1년으로 합산
    var totalMonths = y * 12 + m;
    if (totalMonths <= 0) totalMonths = 1;     // 입력 없음 → 1개월(1년 올림)
    var yrs = Math.ceil(totalMonths / 12);
    return {
      totalMonths: totalMonths,
      years: yrs,
      rawYears: totalMonths / 12,
      rounded: (totalMonths % 12) !== 0
    };
  }

  /* 근속연수공제 */
  function serviceDeduction(years) {
    var y = Math.max(1, Math.floor(num(years, 1)));
    for (var i = 0; i < RULES.serviceDeduction.length; i++) {
      var b = RULES.serviceDeduction[i];
      if (y <= b.upTo) return b.base + b.per * (y - b.from);
    }
    return 0;
  }

  /* 환산급여공제 */
  function convertedDeduction(converted) {
    var cv = Math.max(0, Math.floor(num(converted, 0)));
    for (var i = 0; i < RULES.convertedDeduction.length; i++) {
      var b = RULES.convertedDeduction[i];
      if (cv <= b.upTo) {
        var diff = cv - b.from;
        return b.base + (diff > 0 ? intFloor(diff * b.perNum / b.perDen) : 0);
      }
    }
    return 0;
  }

  /* 기본세율 — 산출세액(환산 기준) */
  function basicTax(base) {
    var t = Math.max(0, Math.floor(num(base, 0)));
    for (var i = 0; i < RULES.basicRate.length; i++) {
      var b = RULES.basicRate[i];
      if (t <= b.upTo) {
        var tax = intFloor(t * b.rate / 100) - b.progressive;
        return {
          rate: b.rate,
          progressive: b.progressive,
          tax: Math.max(0, tax)
        };
      }
    }
    return { rate: 0, progressive: 0, tax: 0 };
  }

  /* 이연퇴직소득 연금수령 과세비율 (연금 실제 수령연차 기준) */
  function irpTaxRatio(actualYear) {
    var y = Math.max(1, Math.floor(num(actualYear, 1)));
    for (var i = 0; i < RULES.irpTaxRatio.length; i++) {
      var b = RULES.irpTaxRatio[i];
      if (y <= b.upTo) {
        return { year: y, ratioNum: b.ratioNum, ratioDen: b.ratioDen, relief: (b.ratioDen - b.ratioNum) / b.ratioDen };
      }
    }
    return { year: y, ratioNum: 50, ratioDen: 100, relief: 0.5 };
  }

  /* 연금수령한도 — 시행령 제40조의2 제3항 제3호 */
  function pensionLimit(balance, limitYear) {
    var y = Math.max(1, Math.floor(num(limitYear, 1)));
    if (y > RULES.limitYears) return { year: y, limit: Infinity, applies: false };
    var divisor = RULES.limitDivisorBase - y;
    if (divisor <= 0) return { year: y, limit: Infinity, applies: false };
    var limit = intFloor(balance * RULES.limitRateNum / (divisor * RULES.limitRateDen));
    return { year: y, limit: limit, applies: true };
  }

  /* IRP 연금수령 계획 — 균등 분할(원 단위 버림, 마지막 해 잔액) */
  function irpPlan(opts) {
    var severance = Math.max(0, Math.floor(num(opts.severance, 0)));
    var incomeTax = Math.max(0, Math.floor(num(opts.incomeTax, 0)));
    var years = clamp(Math.floor(num(opts.irpYears, 10)), 1, 40);
    var waitYears = clamp(Math.floor(num(opts.waitYears, 0)), 0, 10);

    var rows = [];
    var balance = severance;
    var perYear = years > 0 ? intFloor(severance / years) : 0;
    var totalIncomeTax = 0, totalLocalTax = 0, totalWithdraw = 0, totalExcess = 0;

    for (var i = 1; i <= years; i++) {
      var planned = (i === years) ? balance : Math.min(perYear, balance);
      if (balance <= 0) planned = 0;
      var limitYear = waitYears + i;                  // 한도 연차: 55세 도달 과세기간부터 누적
      var actualYear = i;                             // 실제 수령연차: 실제로 받은 해만 누적(시행령 제187조의3)
      var lim = pensionLimit(balance, limitYear);
      var withdrawn = Math.min(planned, balance);
      var excess = 0;
      if (lim.applies && withdrawn > lim.limit) excess = withdrawn - lim.limit;
      var eligible = withdrawn - excess;
      var ratio = irpTaxRatio(actualYear);

      var taxNormal = incomeTax > 0 && severance > 0
        ? intFloor(incomeTax * (eligible / severance) * (ratio.ratioNum / ratio.ratioDen))
        : 0;
      // 한도 초과분은 연금외수령 → 감면 없이 100% 과세
      var taxExcess = incomeTax > 0 && severance > 0
        ? intFloor(incomeTax * (excess / severance))
        : 0;
      var tax = taxNormal + taxExcess;
      var local = intFloor(tax * RULES.localTaxRate);

      rows.push({
        year: i,
        limitYear: limitYear,
        actualYear: actualYear,
        balanceStart: balance,
        limit: lim.applies ? lim.limit : null,
        limitApplies: lim.applies,
        withdrawal: withdrawn,
        excess: excess,
        eligible: eligible,
        relief: ratio.relief,
        taxRatio: ratio.ratioNum / ratio.ratioDen,
        incomeTax: tax,
        localTax: local,
        net: withdrawn - tax - local
      });

      balance -= withdrawn;
      totalWithdraw += withdrawn;
      totalExcess += excess;
      totalIncomeTax += tax;
      totalLocalTax += local;
    }

    var totalTax = totalIncomeTax + totalLocalTax;
    return {
      years: years,
      waitYears: waitYears,
      perYear: perYear,
      rows: rows,
      totalWithdraw: totalWithdraw,
      totalIncomeTax: totalIncomeTax,
      totalLocalTax: totalLocalTax,
      totalTax: totalTax,
      net: severance - totalTax,
      excessTotal: totalExcess,
      limitExceeded: totalExcess > 0,
      limitExceededYears: rows.filter(function (r) { return r.excess > 0; }).map(function (r) { return r.year; })
    };
  }

  /* 전체 계산 */
  function compute(input) {
    input = input || {};
    var severance = Math.max(0, Math.floor(num(input.severance, 0)));
    var svc = serviceYears(input.years, input.months);
    var years = svc.years;

    var serviceDed = Math.min(severance, serviceDeduction(years));
    var taxable = severance - serviceDed;               // 근속연수공제 후 금액
    var converted = taxable > 0 ? intFloor(taxable * 12 / years) : 0;
    var convDed = Math.min(converted, convertedDeduction(converted));
    var taxBase = Math.max(0, converted - convDed);
    var bt = basicTax(taxBase);
    var annualTax = bt.tax;                            // 환산급여 산출세액
    var incomeTax = intFloor(annualTax * years / 12);  // 퇴직소득 산출세액 (제55조 제2항)
    var localTax = intFloor(incomeTax * RULES.localTaxRate);
    var totalTax = incomeTax + localTax;
    var net = severance - totalTax;

    var irpYears = clamp(Math.floor(num(input.irpYears, 20)), 1, 40);
    var waitYears = clamp(Math.floor(num(input.waitYears, 0)), 0, 10);
    var plan = irpPlan({ severance: severance, incomeTax: incomeTax, irpYears: irpYears, waitYears: waitYears });

    var compareYears = [5, 10, 15, 20, 25, 30];
    var compare = compareYears.map(function (n) {
      var p = irpPlan({ severance: severance, incomeTax: incomeTax, irpYears: n, waitYears: waitYears });
      return {
        years: n,
        totalTax: p.totalTax,
        net: p.net,
        savings: totalTax - p.totalTax,
        netVsLump: (severance - p.totalTax) - net,
        limitExceeded: p.limitExceeded
      };
    });

    var warnings = [];
    if (severance > 0 && severance <= RULES.irpTransferThreshold) {
      warnings.push({
        kind: 'info',
        text: '퇴직급여가 300만 원 이하이면 IRP 계정으로 이전하지 않고 일반 계좌로 받을 수 있습니다(근로자퇴직급여 보장법 시행령 제9조 제3호). 이 경우에도 세금은 같은 퇴직소득세로 계산됩니다.'
      });
    }
    if (plan.limitExceeded) {
      warnings.push({
        kind: 'warn',
        text: '연금수령한도를 넘겨 인출하는 해가 ' + plan.limitExceededYears.join(', ') + '년차입니다. 한도를 넘긴 ' + fmt(plan.excessTotal) + '원은 연금외수령으로 보아 감면 없이 100% 과세됩니다(시행령 제40조의2 제5항).'
      });
    }
    if (irpYears < 10) {
      warnings.push({
        kind: 'info',
        text: '연금 실제 수령연차 11년차부터는 감면이 40%로 커집니다(제129조 제1항 제5호의3). 10년 미만으로 나눠 받으면 30% 감면 구간에만 머뭅니다.'
      });
    }
    if (waitYears > 0) {
      warnings.push({
        kind: 'info',
        text: '연금 개시를 ' + waitYears + '년 미뤘습니다. 한도 계산의 연금수령연차는 55세가 되는 과세기간부터 쌓이지만(시행령 제40조의2 제4항), 감면 단계의 실제 수령연차는 실제로 받은 해만 셉니다(시행령 제187조의3).'
      });
    }
    if (input.executive) {
      warnings.push({
        kind: 'warn',
        text: '임원은 퇴직소득금액에 한도가 있습니다(소득세법 제22조 제3항). 2012~2019년 근무분은 총급여 연평균 × 1/10 × 근무연수 × 3배, 2020년 이후 근무분은 2배까지 퇴직소득으로 보고, 넘는 금액은 근로소득으로 과세됩니다. 이 계산기에는 반영되지 않았습니다.'
      });
    }
    if (input.pre2012) {
      warnings.push({
        kind: 'info',
        text: '2012년 12월 31일 이전 근무분이 있으면 그 기간은 종전 규정(정률공제)으로 계산해 안분합니다. 이 계산기는 2013년 1월 1일 이후 근무분 기준(현행 규정)만 계산합니다.'
      });
    }
    if (svc.rounded) {
      warnings.push({
        kind: 'info',
        text: '근속연수는 1년 미만 기간을 1년으로 올려 계산했습니다(제48조 제1항). 입력 ' + svc.totalMonths + '개월 → ' + years + '년.'
      });
    }
    if (severance > 0 && taxable <= 0) {
      warnings.push({
        kind: 'info',
        text: '퇴직급여가 근속연수공제액보다 적어 퇴직소득세가 0원입니다(제48조 제2항).'
      });
    }

    return {
      input: {
        severance: severance,
        years: years,
        months: num(input.months, 0),
        irpYears: irpYears,
        waitYears: waitYears,
        executive: !!input.executive,
        pre2012: !!input.pre2012
      },
      service: svc,
      lump: {
        severance: severance,
        serviceDeduction: serviceDed,
        taxableIncome: taxable,
        convertedSalary: converted,
        convertedDeduction: convDed,
        taxBase: taxBase,
        rate: bt.rate,
        progressive: bt.progressive,
        annualTax: annualTax,
        incomeTax: incomeTax,
        localTax: localTax,
        totalTax: totalTax,
        net: net,
        effectiveRate: severance > 0 ? incomeTax / severance : 0
      },
      irp: plan,
      compare: compare,
      warnings: warnings
    };
  }

  function fmt(v) {
    var s = String(Math.round(Math.abs(Number(v) || 0)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  var api = {
    RULES: RULES,
    compute: compute,
    serviceYears: serviceYears,
    serviceDeduction: serviceDeduction,
    convertedDeduction: convertedDeduction,
    basicTax: basicTax,
    irpTaxRatio: irpTaxRatio,
    pensionLimit: pensionLimit,
    irpPlan: irpPlan
  };

  root.RetirementPlan = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
