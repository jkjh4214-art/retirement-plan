/* ==========================================================================
   퇴직플랜 RetirementPlan — app.js
   입력·표시·공유·결과 이미지
   ========================================================================== */
(function () {
  'use strict';

  var E = (typeof RetirementPlan !== 'undefined') ? RetirementPlan
    : (typeof window !== 'undefined' ? window.RetirementPlan : null);
  if (!E) return;

  var FIELDS = ['severance', 'service-years', 'service-months', 'irp-years', 'wait-years',
    'ck-executive', 'ck-pre2012'];

  function $(id) { return document.getElementById(id); }
  function val(id) { var el = $(id); return el ? (el.value || '') : ''; }
  function checked(id) { var el = $(id); return el ? !!el.checked : false; }
  function setText(id, s) { var el = $(id); if (el) el.textContent = s; }
  function setHTML(id, s) { var el = $(id); if (el) el.innerHTML = s; }
  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }

  /* ── 숫자 표기 ─────────────────────────────────────────────────── */
  function comma(v) {
    var s = String(Math.round(Math.abs(Number(v) || 0)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(v) { return comma(v) + '원'; }
  function manwon(v) {
    var n = Number(v) || 0;
    if (n === 0) return '0원';
    if (n >= 100000000) {
      var eok = n / 100000000;
      return (Math.round(eok * 100) / 100).toString().replace(/\.0+$/, '') + '억 원';
    }
    if (n >= 10000) {
      var man = n / 10000;
      return (Math.round(man * 10) / 10).toString().replace(/\.0$/, '') + '만 원';
    }
    return comma(n) + '원';
  }
  function num(id) {
    var raw = String(val(id)).replace(/[^0-9]/g, '');
    return raw ? parseInt(raw, 10) : 0;
  }
  function pct(v) { return (Math.round((Number(v) || 0) * 1000) / 10) + '%'; }

  /* ── 입력 읽기 ─────────────────────────────────────────────────── */
  function readInput() {
    return {
      severance: num('severance'),
      years: num('service-years'),
      months: num('service-months'),
      irpYears: parseInt(val('irp-years') || '20', 10),
      waitYears: parseInt(val('wait-years') || '0', 10),
      executive: checked('ck-executive'),
      pre2012: checked('ck-pre2012')
    };
  }

  /* ── URL 공유 ─────────────────────────────────────────────────── */
  function buildQuery(input) {
    var q = [];
    q.push('sv=' + input.severance);
    q.push('sy=' + input.years);
    q.push('sm=' + input.months);
    q.push('iy=' + input.irpYears);
    q.push('wy=' + input.waitYears);
    if (input.executive) q.push('ex=1');
    if (input.pre2012) q.push('p12=1');
    return q.join('&');
  }
  function restoreFromUrl() {
    if (typeof location === 'undefined' || !location.search) return;
    var q = location.search.substring(1);
    if (!q) return;
    q.split('&').forEach(function (kv) {
      var p = kv.split('=');
      var k = p[0], v = decodeURIComponent(p[1] || '');
      var map = { sv: 'severance', sy: 'service-years', sm: 'service-months', iy: 'irp-years', wy: 'wait-years' };
      if (map[k]) { var el = $(map[k]); if (el) el.value = v; }
      if (k === 'ex') { var ex = $('ck-executive'); if (ex) ex.checked = (v === '1'); }
      if (k === 'p12') { var p12 = $('ck-pre2012'); if (p12) p12.checked = (v === '1'); }
    });
  }
  function syncUrl() {
    if (typeof history === 'undefined' || !history.replaceState) return;
    try {
      history.replaceState(null, '', location.pathname + '?' + buildQuery(readInput()));
    } catch (e) { /* file:// 등에서는 무시 */ }
  }

  /* ── 경고 ─────────────────────────────────────────────────────── */
  function renderWarnings(r) {
    var box = $('warn-list');
    if (!box) return;
    var html = r.warnings.map(function (w) {
      return '<div class="warn ' + (w.kind === 'warn' ? 'high' : 'low') + '"><p>' + w.text + '</p></div>';
    }).join('');
    box.innerHTML = html;
  }

  /* ── 렌더 ─────────────────────────────────────────────────────── */
  function render() {
    var input = readInput();
    var r = E.compute(input);
    var L = r.lump, I = r.irp;

    show('input-error', false);
    if (!input.severance) {
      setHTML('input-error', '퇴직급여액을 넣어 주세요. 예: 100000000');
      show('input-error', true);
    }

    /* KPI */
    setText('kpi-tax', won(L.totalTax));
    setText('kpi-tax-foot', '소득세 ' + won(L.incomeTax) + ' + 지방 ' + won(L.localTax));
    setText('kpi-net', won(L.net));
    setText('kpi-net-foot', '퇴직급여 ' + manwon(L.severance) + ' 기준');
    setText('kpi-irp-label', 'IRP ' + I.years + '년 연금 총 세액');
    setText('kpi-irp', won(I.totalTax));
    setText('kpi-irp-foot', I.limitExceeded ? '한도 초과 ' + I.limitExceededYears.length + '개 연차 포함' : '감면 반영 · 한도 내');
    setText('kpi-save', won(L.totalTax - I.totalTax));
    setText('kpi-save-foot', L.totalTax > 0 ? pct((L.totalTax - I.totalTax) / L.totalTax) + ' 줄어듦' : '세액 0원');

    /* 요약 카드 */
    setText('rec-tag', I.limitExceeded ? '한도 초과 주의' : '절세 가능');
    setText('rec-title', '일시금 ' + won(L.totalTax) + ' → IRP ' + I.years + '년 ' + won(I.totalTax));
    setText('rec-text', '퇴직급여 ' + won(L.severance) + ' · 근속 ' + r.service.years + '년 · 퇴직소득 과세표준 ' + won(L.taxBase) + ' (세율 ' + L.rate + '%)');
    setText('rec-foot', '실수령액은 일시금 ' + won(L.net) + ', IRP 연금 ' + won(I.net) + ' — 차이 ' + won(I.net - L.net) + '.');

    /* 계산 근거 */
    setText('bd-severance', won(L.severance));
    setText('bd-years', r.service.years + '년');
    setText('bd-svcded', won(L.serviceDeduction));
    setText('bd-svcded-note', r.service.years <= 5 ? '100만 × ' + r.service.years + '년'
      : r.service.years <= 10 ? '500만 + 200만 × ' + (r.service.years - 5)
        : r.service.years <= 20 ? '1,500만 + 250만 × ' + (r.service.years - 10)
          : '4,000만 + 300만 × ' + (r.service.years - 20));
    setText('bd-taxable', won(L.taxableIncome));
    setText('bd-converted', won(L.convertedSalary));
    setText('bd-convded', won(L.convertedDeduction));
    setText('bd-convded-note', L.convertedSalary <= 8000000 ? '전액 공제'
      : L.convertedSalary <= 70000000 ? '800만 + 초과분 60%'
        : L.convertedSalary <= 100000000 ? '4,520만 + 초과분 55%'
          : L.convertedSalary <= 300000000 ? '6,170만 + 초과분 45%'
            : '1억 5,170만 + 초과분 35%');
    setText('bd-base', won(L.taxBase));
    setText('bd-annual', won(L.annualTax));
    setText('bd-annual-note', L.taxBase > 0 ? '과세표준 × ' + L.rate + '% − 누진 ' + won(L.progressive) : '과세표준 0');
    setText('bd-tax', won(L.incomeTax));
    setText('bd-local', won(L.localTax));
    setText('bd-total', won(L.totalTax));
    setText('bd-net', won(L.net));
    setText('calc-note', '근속연수공제 ' + won(L.serviceDeduction) + ' · 환산급여 ' + won(L.convertedSalary)
      + ' · 환산급여공제 ' + won(L.convertedDeduction) + ' · 과세표준 ' + won(L.taxBase)
      + ' · 실효세율 ' + pct(L.effectiveRate) + ' (퇴직급여 대비 소득세).');

    /* 일시금 vs IRP */
    setText('vs-lump', '감면 없음');
    setText('l-tax', won(L.totalTax));
    setText('l-net', won(L.net));
    setText('l-note', L.severance > 0 ? '퇴직급여의 ' + pct(L.totalTax / L.severance) + '가 세금입니다.' : '-');

    setText('vs-irp', I.limitExceeded ? '한도 초과 있음' : '한도 내');
    setText('i-tax', won(I.totalTax));
    setText('i-net', won(I.net));
    setText('i-save', won(L.totalTax - I.totalTax));
    setText('i-note', I.limitExceeded
      ? '한도 초과 ' + won(I.excessTotal) + '은 감면 없이 100% 과세됩니다.'
      : '연금 실제 수령연차에 따라 30·40·50% 감면이 적용됩니다.');

    /* 연차별 */
    var rows = I.rows.map(function (row) {
      var limitTxt = row.limitApplies ? comma(row.limit) : '한도 없음';
      return '<tr>'
        + '<td>' + row.year + '년차</td>'
        + '<td class="num">' + comma(row.balanceStart) + '</td>'
        + '<td class="num">' + limitTxt + '</td>'
        + '<td class="num">' + comma(row.withdrawal) + '</td>'
        + '<td class="num">' + (row.excess > 0 ? '<b>' + comma(row.excess) + '</b>' : '0') + '</td>'
        + '<td class="num">' + Math.round(row.relief * 100) + '%' + '</td>'
        + '<td class="num">' + comma(row.incomeTax + row.localTax) + '</td>'
        + '<td class="num">' + comma(row.net) + '</td>'
        + '</tr>';
    }).join('');
    setHTML('year-body', rows);
    setText('year-note', '총 인출 ' + won(I.totalWithdraw) + ' · 세액 ' + won(I.totalTax)
      + ' · 실수령 ' + won(I.net) + '. 한도는 연초 평가액 기준이며, 초과분은 연금외수령으로 봅니다.');

    /* 기간별 비교 */
    setHTML('span-body', r.compare.map(function (c) {
      var diff = c.totalTax - r.lump.totalTax;
      return '<tr' + (c.years === I.years ? ' class="is-current"' : '') + '>'
        + '<td>' + c.years + '년</td>'
        + '<td class="num">' + comma(c.totalTax) + '</td>'
        + '<td class="num">' + (diff <= 0 ? '−' + comma(-diff) : '+' + comma(diff)) + '</td>'
        + '<td class="num">' + (c.limitExceeded ? '있음' : '없음') + '</td>'
        + '</tr>';
    }).join(''));

    renderWarnings(r);
    syncUrl();
    window.__last = r;
    return r;
  }

  /* ── 요약 텍스트 ───────────────────────────────────────────────── */
  function summaryText(r) {
    var L = r.lump, I = r.irp;
    var lines = [];
    lines.push('[퇴직플랜] 퇴직급여 ' + won(L.severance) + ' · 근속 ' + r.service.years + '년');
    lines.push('· 근속연수공제 ' + won(L.serviceDeduction) + ' → 환산급여 ' + won(L.convertedSalary) + ' → 환산급여공제 ' + won(L.convertedDeduction));
    lines.push('· 과세표준 ' + won(L.taxBase) + ' (기본세율 ' + L.rate + '%)');
    lines.push('· 퇴직소득세 ' + won(L.incomeTax) + ' + 지방소득세 ' + won(L.localTax) + ' = ' + won(L.totalTax));
    lines.push('· 일시금 실수령액: ' + won(L.net));
    lines.push('· IRP ' + I.years + '년 연금수령: 총 세액 ' + won(I.totalTax) + ' · 실수령 ' + won(I.net));
    lines.push('· 일시금 대비 절세액: ' + won(L.totalTax - I.totalTax) + (I.limitExceeded ? ' (한도 초과 ' + won(I.excessTotal) + ' 포함)' : ''));
    lines.push('· 근거: 소득세법 제48조·제55조·제129조, 시행령 제40조의2 (2026-12-18 확인)');
    lines.push('https://jkjh4214-art.github.io/retirement-plan/');
    return lines.join('\n');
  }

  function copyText(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select && ta.select();
      var ok = document.execCommand ? document.execCommand('copy') : false;
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  /* ── 결과 이미지 (1080×1350) ───────────────────────────────────── */
  function exportCard() {
    var r = window.__last || render();
    var L = r.lump, I = r.irp;
    var canvas = document.createElement('canvas');
    if (!canvas || !canvas.getContext) return false;
    var W = 1080, H = 1350;
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (!ctx) return false;

    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f1f5fb');
    bg.addColorStop(1, '#e2ecf7');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1d4e89';
    ctx.fillRect(0, 0, W, 14);

    ctx.fillStyle = '#1d4e89';
    ctx.font = '700 34px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('퇴직플랜 RetirementPlan', 70, 110);
    ctx.fillStyle = '#64717f';
    ctx.font = '500 26px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('퇴직금 세금 · IRP 연금수령 절세', 70, 152);

    ctx.fillStyle = '#141b24';
    ctx.font = '800 54px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('퇴직급여 ' + comma(L.severance) + '원', 70, 242);
    ctx.fillStyle = '#35414f';
    ctx.font = '600 30px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('근속 ' + r.service.years + '년 · 과세표준 ' + comma(L.taxBase) + '원 · 세율 ' + L.rate + '%', 70, 294);

    var cards = [
      ['일시금 세금', won(L.totalTax)],
      ['일시금 실수령', won(L.net)],
      ['IRP ' + I.years + '년 세금', won(I.totalTax)],
      ['일시금 대비 절세', won(L.totalTax - I.totalTax)]
    ];
    var cw = (W - 70 * 2 - 24) / 2, ch = 150;
    cards.forEach(function (c, i) {
      var x = 70 + (i % 2) * (cw + 24);
      var y = 342 + Math.floor(i / 2) * (ch + 20);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#d3e0ef';
      ctx.lineWidth = 2;
      roundRect(ctx, x, y, cw, ch, 20);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#64717f';
      ctx.font = '600 24px system-ui, -apple-system, "Malgun Gothic", sans-serif';
      ctx.fillText(c[0], x + 26, y + 52);
      ctx.fillStyle = '#1d4e89';
      ctx.font = '800 40px system-ui, -apple-system, "Malgun Gothic", sans-serif';
      ctx.fillText(c[1], x + 26, y + 108);
    });

    var y0 = 700;
    ctx.fillStyle = '#141b24';
    ctx.font = '700 32px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('공제', 70, y0);
    ctx.fillStyle = '#35414f';
    ctx.font = '500 27px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('근속연수 ' + comma(L.serviceDeduction) + ' · 환산급여 ' + comma(L.convertedSalary) + ' · 공제 ' + comma(L.convertedDeduction), 190, y0);

    ctx.fillStyle = '#141b24';
    ctx.font = '700 32px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('세금', 70, y0 + 76);
    ctx.fillStyle = '#35414f';
    ctx.font = '500 27px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('소득세 ' + comma(L.incomeTax) + ' + 지방 ' + comma(L.localTax) + '원', 190, y0 + 76);

    ctx.fillStyle = '#141b24';
    ctx.font = '700 32px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('감면', 70, y0 + 152);
    ctx.fillStyle = I.limitExceeded ? '#b4451f' : '#35414f';
    ctx.font = '500 27px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText(I.limitExceeded
      ? '한도 초과 ' + comma(I.excessTotal) + '원 — 감면 없이 100% 과세'
      : '연금수령 ' + I.years + '년 · 30% 감면 구간부터', 190, y0 + 152);

    ctx.fillStyle = '#1d4e89';
    ctx.font = '700 28px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('30% 감면(1~10년차) · 40%(11~20년차) · 50%(21년차~)', 70, 1020);

    ctx.fillStyle = '#64717f';
    ctx.font = '500 24px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('근거: 소득세법 제48조·제55조·제129조, 시행령 제40조의2·제187조의3', 70, 1120);
    ctx.fillText('계산 결과는 참고용이며 실제 세액은 원천징수·세무대리인 확인으로 확정됩니다.', 70, 1156);
    ctx.fillStyle = '#1d4e89';
    ctx.font = '700 26px system-ui, -apple-system, "Malgun Gothic", sans-serif';
    ctx.fillText('jkjh4214-art.github.io/retirement-plan/', 70, 1270);

    try {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (!blob) return;
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'retirement-plan-' + L.severance + '.png';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        }, 'image/png');
      } else if (canvas.toDataURL) {
        var a2 = document.createElement('a');
        a2.href = canvas.toDataURL('image/png');
        a2.download = 'retirement-plan.png';
        document.body.appendChild(a2);
        a2.click();
        document.body.removeChild(a2);
      }
      return true;
    } catch (e) { return false; }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* ── 초기화 ───────────────────────────────────────────────────── */
  function init() {
    restoreFromUrl();

    FIELDS.forEach(function (id) {
      var el = $(id);
      if (!el || !el.addEventListener) return;
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });

    var btnCopy = $('btn-copy');
    if (btnCopy && btnCopy.addEventListener) {
      btnCopy.addEventListener('click', function () {
        var r = window.__last || render();
        copyText(summaryText(r)).then(function (ok) {
          setText('share-msg', ok ? '요약을 복사했습니다.' : '복사가 막혔습니다. 화면의 값을 직접 선택해 주세요.');
        });
      });
    }
    var btnLink = $('btn-link');
    if (btnLink && btnLink.addEventListener) {
      btnLink.addEventListener('click', function () {
        var url = location.origin + location.pathname + '?' + buildQuery(readInput());
        copyText(url).then(function (ok) {
          setText('share-msg', ok ? '조건 링크를 복사했습니다.' : '복사가 막혔습니다. 주소창의 주소를 복사해 주세요.');
        });
      });
    }
    var btnCard = $('btn-card');
    if (btnCard && btnCard.addEventListener) {
      btnCard.addEventListener('click', function () {
        var ok = exportCard();
        setText('share-msg', ok ? '결과 이미지를 저장했습니다 (1080×1350).' : '이 브라우저에서는 이미지 저장이 지원되지 않습니다.');
      });
    }

    render();
    if (document.readyState === 'loading' && document.addEventListener) {
      document.addEventListener('DOMContentLoaded', render);
    }
  }

  init();
})();
