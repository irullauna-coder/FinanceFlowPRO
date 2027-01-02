/**
 * js/portfolio-v2.js — Launa Finance Pro V2.0
 * Modul Portofolio, Neraca, Arus Kas (Kiyosaki SVG), Rasio Kebebasan Finansial & Daftar Liabilitas.
 * Selaras dengan desain Desktop (16:10 / 1280+) & Android Responsif (360–412 px), Dark & Light Mode.
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});

  const PALETTE = Object.freeze({
    kas: '#3B82F6',          // Biru
    yield: '#10B981',        // Emerald
    emas: '#F59E0B',         // Amber-Emas
    cc: '#F472B6',           // Magenta Muda (+ arsir ///)
    cicilan: '#DC2626',      // Merah Tua Solid
    netDark: '#F8FAFC',
    netDarkPt: '#FBBF24',
    netLight: '#16332D',
    netLightPt: '#10B981'
  });

  const ui = {
    range: '6B',           // '6B' | '1T' | 'ALL'
    compMode: 'current',   // 'current' | 'target'
    ffBasis: 'current',    // 'current' | 'avg3'
    mobileTab: 'assets',   // 'assets' | 'liab'
    editingAssetId: null,
    openInfoKey: null
  };

  let chartTrend = null;
  let chartComp = null;

  function esc(v) {
    return typeof FF.escapeHtml === 'function' ? FF.escapeHtml(v) : String(v == null ? '' : v);
  }

  function isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ||
      document.documentElement.classList.contains('dark');
  }

  function isHidden() {
    return Boolean(FF.state && FF.state.hideBalances);
  }

  function fmtRp(val) {
    if (isHidden()) return 'Rp ••••••';
    const n = Math.round(Number(val) || 0);
    const sign = n < 0 ? '-' : '';
    return sign + 'Rp ' + Math.abs(n).toLocaleString('id-ID');
  }

  function fmtRpShort(val, forceDec) {
    if (isHidden()) return '••••';
    const n = Number(val) || 0;
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    if (abs >= 1e9) return sign + 'Rp ' + (abs / 1e9).toFixed(2).replace('.', ',') + ' M';
    if (abs >= 1e6) {
      const jt = abs / 1e6;
      const dec = forceDec !== undefined ? forceDec : (Math.abs(jt - Math.round(jt)) < 0.05 ? 0 : 1);
      return sign + 'Rp ' + jt.toFixed(dec).replace('.', ',') + ' jt';
    }
    if (abs >= 1e3) return sign + 'Rp ' + Math.round(abs / 1e3) + ' rb';
    return sign + 'Rp ' + Math.round(abs);
  }

  function fmtJt(val, dec) {
    if (isHidden()) return '••';
    const n = Number(val) || 0;
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n) / 1e6;
    const d = dec !== undefined ? dec : (Math.abs(abs - Math.round(abs)) < 0.05 ? 0 : (abs < 10 ? 2 : 1));
    return sign + abs.toFixed(d).replace('.', ',') + ' jt';
  }

  function fmtPct(val, dec) {
    if (val === null || val === undefined || !isFinite(Number(val))) return '—';
    const d = dec === undefined ? 1 : dec;
    return Number(val).toFixed(d).replace('.', ',') + '%';
  }

  function notify(msg, type) {
    if (typeof FF.toast === 'function') FF.toast(msg, type || 'info');
    else if (typeof FF.showToast === 'function') FF.showToast(msg, type || 'info');
    else console.log('[Launa Finance Pro ' + (type || 'info') + '] ' + msg);
  }

  function getPrefNum(key, fallback) {
    const raw = typeof FF.getSettingValue === 'function' ? FF.getSettingValue(key, '') : '';
    const n = Number(String(raw).replace(',', '.'));
    return isFinite(n) && raw !== '' ? n : fallback;
  }

  function createDiagonalHatchPattern(ctx, bgHex, stripeHex) {
    const patCanvas = document.createElement('canvas');
    patCanvas.width = 10;
    patCanvas.height = 10;
    const pctx = patCanvas.getContext('2d');
    if (!pctx) return bgHex;
    pctx.fillStyle = bgHex;
    pctx.fillRect(0, 0, 10, 10);
    pctx.strokeStyle = stripeHex || 'rgba(255,255,255,0.45)';
    pctx.lineWidth = 2;
    pctx.beginPath();
    pctx.moveTo(-2, 10);
    pctx.lineTo(10, -2);
    pctx.moveTo(2, 14);
    pctx.lineTo(14, 2);
    pctx.stroke();
    return ctx.createPattern(patCanvas, 'repeat') || bgHex;
  }

  function daysSince(dateStr) {
    if (!dateStr) return 999;
    const m = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return 999;
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const nowStr = (typeof FF.todayWita === 'function' ? FF.todayWita() : '2026-12-29');
    const nm = String(nowStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    const nowDt = nm ? new Date(Number(nm[1]), Number(nm[2]) - 1, Number(nm[3])) : new Date();
    return Math.floor((nowDt - dt) / 86400000);
  }

  function infoIconHtml(key, text) {
    return '<button type="button" class="lf-info-btn" data-lf-info="' + esc(key) + '" aria-label="Informasi rumus" title="' + esc(text) + '">i</button>' +
      (ui.openInfoKey === key
        ? '<div class="lf-info-popover" role="tooltip">' + esc(text) + '</div>'
        : '');
  }

  function destroyCharts() {
    if (chartTrend && typeof chartTrend.destroy === 'function') {
      chartTrend.destroy();
      chartTrend = null;
    }
    if (chartComp && typeof chartComp.destroy === 'function') {
      chartComp.destroy();
      chartComp = null;
    }
  }

  function getSnapshotsFiltered(summary) {
    const raw = Array.isArray(FF.state.snapshots) ? FF.state.snapshots.slice() : [];
    raw.sort(function (a, b) { return String(a.Periode) < String(b.Periode) ? -1 : 1; });

    if (raw.length === 0) {
      return [{
        Periode: summary.Periode,
        Kas_Cair: summary.Kas_Cair,
        Invest_Yield: summary.Invest_Yield,
        Invest_NonYield: summary.Invest_NonYield,
        Liab_CC: summary.Liab_CC,
        Liab_Cicilan: summary.Liab_Cicilan,
        Net_Worth: summary.Net_Worth,
        Expense_Rutin: summary.Expense_Total
      }];
    }

    if (ui.range === '6B') return raw.slice(-6);
    if (ui.range === '1T') return raw.slice(-12);
    return raw;
  }

  function formatPeriodeLabel(ym, shortOnly) {
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
    const p = String(ym || '').split('-');
    if (p.length !== 2) return String(ym || '');
    const mName = names[Number(p[1]) - 1] || p[1];
    return shortOnly ? mName : (mName + " '" + p[0].slice(2));
  }

  function getCcAccountRow(summary) {
    const isDemo = FF.state.mode === 'demo';
    if (isDemo) {
      return {
        nama: 'CC / PayLater',
        used: summary.Liab_CC,
        dueDay: (FF.DEMO_SEED && FF.DEMO_SEED.demo_balance_sheet && FF.DEMO_SEED.demo_balance_sheet.cc_due_day) || '10'
      };
    }
    const ccAcc = (FF.state.master_akun || []).find(function (a) {
      return FF.isActiveRecord(a) && String(a.Tipe || '').trim() === 'Kartu Kredit';
    });
    if (!ccAcc && summary.Liab_CC <= 0) return null;
    return {
      nama: ccAcc ? ccAcc.Nama_Akun : 'CC / PayLater',
      used: summary.Liab_CC,
      dueDay: '10'
    };
  }

  function getExpenseBasis(summary, snaps) {
    if (ui.ffBasis !== 'avg3' || !snaps.length) {
      return { value: summary.Expense_Total, label: 'Bln Ini' };
    }
    const last3 = snaps.slice(-3);
    const sum = last3.reduce(function (acc, s) { return acc + FF.safeNum(s.Expense_Rutin, summary.Expense_Total); }, 0);
    return { value: Math.round(sum / last3.length), label: 'Rata² ' + last3.length + ' Bln' };
  }

  /* Plugin Chart.js: Label positif (+50 jt), pill negatif (-10 jt), dan pill NW (NW 40 jt) bebas tabrakan */
  function buildTrendLabelsPlugin(isMobile, dark) {
    return {
      id: 'lfTrendDataLabels',
      afterDatasetsDraw: function (chart) {
        if (isHidden()) return;
        const ctx = chart.ctx;
        const xScale = chart.scales.x;
        const yScale = chart.scales.y;
        if (!xScale || !yScale) return;
        const count = chart.data.labels.length;
        if (!count) return;

        const drawPill = function (text, x, y, bg, border, fg, fontSize) {
          ctx.save();
          ctx.font = '700 ' + (fontSize || 10) + 'px Inter, system-ui, sans-serif';
          const tw = ctx.measureText(text).width;
          const pw = tw + 10;
          const ph = (fontSize || 10) + 7;
          const rx = x - pw / 2;
          const ry = y - ph / 2;
          const r = 5;
          ctx.beginPath();
          ctx.moveTo(rx + r, ry);
          ctx.arcTo(rx + pw, ry, rx + pw, ry + ph, r);
          ctx.arcTo(rx + pw, ry + ph, rx, ry + ph, r);
          ctx.arcTo(rx, ry + ph, rx, ry, r);
          ctx.arcTo(rx, ry, rx + pw, ry, r);
          ctx.closePath();
          ctx.fillStyle = bg;
          ctx.fill();
          if (border) {
            ctx.strokeStyle = border;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.fillStyle = fg;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, x, y + 0.5);
          ctx.restore();
        };

        for (let i = 0; i < count; i++) {
          if (isMobile && i !== count - 1) continue;

          let posSum = 0;
          let negSum = 0;
          let nwVal = 0;
          chart.data.datasets.forEach(function (ds) {
            const v = Number(ds.data[i]) || 0;
            if (ds.type === 'line') {
              nwVal = v;
            } else if (v >= 0) {
              posSum += v;
            } else {
              negSum += v;
            }
          });

          const x = xScale.getPixelForValue(i);
          const yPos = yScale.getPixelForValue(posSum);
          const yNeg = yScale.getPixelForValue(negSum);
          const yNw = yScale.getPixelForValue(nwVal);

          // Label total aset di atas batang positif
          if (posSum > 0) {
            ctx.save();
            ctx.font = '700 ' + (isMobile ? 10 : 11) + 'px Inter, system-ui, sans-serif';
            ctx.fillStyle = dark ? '#34D399' : '#047857';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText('+' + fmtJt(posSum, 0), x, yPos - 5);
            ctx.restore();
          }

          // Pill negatif kontras tinggi di bawah batang liabilitas
          if (negSum < 0) {
            drawPill(
              fmtJt(negSum, 0),
              x,
              yNeg + 11,
              dark ? '#3B1219' : '#FEE2E2',
              '#F43F5E',
              dark ? '#FFE4E6' : '#9F1239',
              isMobile ? 9 : 10
            );
          }

          // Pill Net Worth hanya di desktop (mobile gaya tooltip-first)
          if (!isMobile) {
            const offset = nwVal < 0 ? -14 : 14;
            const safeY = Math.abs(yNw - yScale.getPixelForValue(0)) < 12 ? yNw - 16 : yNw + offset;
            drawPill(
              'NW ' + fmtJt(nwVal, 0),
              x + (i === count - 1 ? -4 : 0),
              safeY,
              dark ? 'rgba(13, 27, 24, 0.92)' : 'rgba(255, 255, 255, 0.95)',
              dark ? 'rgba(16, 185, 129, 0.5)' : '#94A3B8',
              dark ? '#ECFDF5' : '#0F172A',
              9.5
            );
          }
        }
      }
    };
  }

  function renderHeroAndCompCharts(summary, snaps) {
    if (!global.Chart) return;
    destroyCharts();

    const dark = isDark();
    const textCol = dark ? '#94A3B8' : '#475569';
    const gridCol = dark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
    const zeroCol = dark ? 'rgba(226,232,240,0.45)' : 'rgba(15,23,42,0.35)';
    const netCol = dark ? PALETTE.netDark : PALETTE.netLight;
    const netPtCol = dark ? PALETTE.netDarkPt : PALETTE.netLightPt;
    const isMobile = global.innerWidth < 640;

    // 1. HERO CHART: TREN NERACA
    const trendCanvas = document.getElementById('lfTrendChart');
    if (trendCanvas) {
      const ctx = trendCanvas.getContext('2d');
      const ccPattern = createDiagonalHatchPattern(ctx, PALETTE.cc, dark ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.55)');
      const labels = snaps.map(function (s) { return formatPeriodeLabel(s.Periode, isMobile); });

      chartTrend = new global.Chart(ctx, {
        type: 'bar',
        plugins: [buildTrendLabelsPlugin(isMobile, dark)],
        data: {
          labels: labels,
          datasets: [
            { label: 'Kas Cair', data: snaps.map(function (s) { return FF.safeNum(s.Kas_Cair, 0); }), backgroundColor: PALETTE.kas, stack: 'neraca', barPercentage: isMobile ? 0.64 : 0.46, categoryPercentage: 0.9 },
            { label: 'Aset Arus Kas (Yield)', data: snaps.map(function (s) { return FF.safeNum(s.Invest_Yield, 0); }), backgroundColor: PALETTE.yield, stack: 'neraca', barPercentage: isMobile ? 0.64 : 0.46, categoryPercentage: 0.9 },
            { label: 'Emas / Lindung Nilai', data: snaps.map(function (s) { return FF.safeNum(s.Invest_NonYield, 0); }), backgroundColor: PALETTE.emas, stack: 'neraca', borderRadius: { topLeft: 3, topRight: 3 }, barPercentage: isMobile ? 0.64 : 0.46, categoryPercentage: 0.9 },
            { label: 'CC / PayLater (Arsir)', data: snaps.map(function (s) { return -Math.abs(FF.safeNum(s.Liab_CC, 0)); }), backgroundColor: ccPattern, borderColor: PALETTE.cc, borderWidth: 1, stack: 'neraca', barPercentage: isMobile ? 0.64 : 0.46, categoryPercentage: 0.9 },
            { label: 'Cicilan / Utang', data: snaps.map(function (s) { return -Math.abs(FF.safeNum(s.Liab_Cicilan, 0)); }), backgroundColor: PALETTE.cicilan, stack: 'neraca', borderRadius: { bottomLeft: 3, bottomRight: 3 }, barPercentage: isMobile ? 0.64 : 0.46, categoryPercentage: 0.9 },
            {
              type: 'line',
              label: 'Net Worth (Garis)',
              data: snaps.map(function (s) { return FF.safeNum(s.Net_Worth, 0); }),
              borderColor: netCol,
              backgroundColor: netPtCol,
              pointBackgroundColor: netPtCol,
              pointBorderColor: dark ? '#0D1514' : '#FFFFFF',
              pointBorderWidth: 2,
              pointRadius: isMobile ? 4 : 5,
              borderWidth: 2.5,
              tension: 0.15,
              order: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 18, bottom: 16, left: 4, right: 8 } },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              display: !isMobile,
              position: 'top',
              align: 'start',
              labels: { color: textCol, boxWidth: 12, padding: 12, font: { size: 11 }, usePointStyle: true }
            },
            tooltip: {
              backgroundColor: dark ? 'rgba(13, 21, 20, 0.96)' : 'rgba(15, 23, 42, 0.94)',
              borderColor: dark ? 'rgba(16, 185, 129, 0.35)' : 'rgba(148,163,184,0.3)',
              borderWidth: 1,
              callbacks: {
                label: function (item) {
                  return ' ' + item.dataset.label + ': ' + fmtRp(item.parsed.y);
                }
              }
            }
          },
          scales: {
            x: { stacked: true, grid: { display: false }, ticks: { color: textCol, font: { size: isMobile ? 11 : 12, weight: '600' }, padding: 10 } },
            y: {
              stacked: true,
              title: isMobile ? { display: false } : { display: true, text: 'Juta Rp', color: textCol, font: { size: 11 } },
              grid: {
                color: function (ctx) { return ctx.tick && ctx.tick.value === 0 ? zeroCol : gridCol; },
                lineWidth: function (ctx) { return ctx.tick && ctx.tick.value === 0 ? 1.5 : 1; }
              },
              ticks: {
                color: textCol,
                font: { size: isMobile ? 10 : 11 },
                callback: function (v) { return isHidden() ? '••' : Math.round(v / 1e6); }
              }
            }
          }
        }
      });
    }
  }

  function renderInvestmentsV2(containerArg) {
    const container = containerArg || document.getElementById('view-investments');
    if (!container) return;

    const isDemo = FF.state.mode === 'demo';
    const summary = FF.computeBalanceSheetSummary();
    const snaps = getSnapshotsFiltered(summary);
    const totalSnapsAll = Array.isArray(FF.state.snapshots) ? FF.state.snapshots.length : 0;

    // Semantic classes
    const runwayCls = summary.Runway_Bln === null ? 'is-neutral'
      : (summary.Runway_Bln >= 6 ? 'is-good' : (summary.Runway_Bln >= 3 ? 'is-warn' : 'is-bad'));
    const runwayNote = summary.Runway_Bln === null ? ''
      : (summary.Runway_Bln < 3 ? ' (< 3 bln)' : (summary.Runway_Bln >= 6 ? ' (Aman)' : ' (Waspada)'));
    const dsrCls = summary.DSR_Pct === null ? 'is-neutral'
      : (summary.DSR_Pct <= 30 ? 'is-good' : (summary.DSR_Pct <= 40 ? 'is-warn' : 'is-bad'));
    const dsrLabel = summary.DSR_Pct === null ? '' : (summary.DSR_Pct <= 30 ? ' (Aman < 30%)' : (summary.DSR_Pct <= 40 ? ' (Waspada)' : ' (Tinggi)'));
    const dtaCls = summary.DTA_Pct === null ? 'is-neutral'
      : (summary.DTA_Pct < 30 ? 'is-good' : (summary.DTA_Pct <= 50 ? 'is-warn' : 'is-bad'));
    const dtaWord = summary.DTA_Pct === null ? '' : (summary.DTA_Pct < 30 ? 'Sehat' : (summary.DTA_Pct <= 50 ? 'Waspada' : 'Tinggi'));

    // Komposisi persentase
    const totA = summary.Total_Aset || 0;
    const totL = summary.Total_Liabilitas || 0;
    const maxComp = Math.max(totA, totL, 1);
    const kasPct = totA > 0 ? Math.round((summary.Kas_Cair / totA) * 100) : 0;
    const yldPct = totA > 0 ? Math.round((summary.Invest_Yield / totA) * 100) : 0;
    const emsPct = totA > 0 ? Math.max(0, 100 - kasPct - yldPct) : 0;
    const asetBarWidth = totA > 0 ? Math.max(8, (totA / maxComp) * 100) : 0;
    const liabBarWidth = totL > 0 ? Math.max(4, (totL / maxComp) * 100) : 0;
    const ccShareOfLiab = totL > 0 ? (summary.Liab_CC / totL) * 100 : 0;
    const cicilShareOfLiab = totL > 0 ? (summary.Liab_Cicilan / totL) * 100 : 0;

    // Target alokasi
    const tKas = getPrefNum('TARGET_ALOKASI_KAS_PCT', 20);
    const tYld = getPrefNum('TARGET_ALOKASI_YIELD_PCT', 70);
    const tEms = getPrefNum('TARGET_ALOKASI_EMAS_PCT', 10);

    // Rasio Kebebasan Finansial
    const basis = getExpenseBasis(summary, snaps);
    const expBasis = basis.value;
    const yieldPctThn = Math.max(0.5, getPrefNum('ASUMSI_YIELD_BERSIH_PCT', 6));
    const ffRatio = expBasis > 0 ? Number(((summary.Income_Pasif / expBasis) * 100).toFixed(2)) : 0;
    const ffGap = Math.max(0, Math.round(expBasis - summary.Income_Pasif));
    const targetAset = expBasis > 0 ? Math.round((expBasis * 12) / (yieldPctThn / 100)) : 0;
    const zoomMax = ffRatio < 10 ? 10 : (ffRatio < 25 ? 25 : (ffRatio < 50 ? 50 : 100));
    const zoomFillPct = Math.min(100, Math.max(0, (ffRatio / zoomMax) * 100));
    const mainFillPct = Math.min(100, Math.max(0, ffRatio));

    // Aset & Liabilitas
    const activeAssets = (FF.state.portofolio_investasi || []).filter(FF.isAssetActive);
    const latestUpdate = activeAssets.reduce(function (mx, a) {
      const d = String(a.Tgl_Update || '');
      return d > mx ? d : mx;
    }, '') || (isDemo ? '28 Des 2026' : '—');
    const ccRow = getCcAccountRow(summary);
    const activeLiabs = (FF.state.liabilitas || []).filter(function (l) {
      return l && String(l.Status || '').toUpperCase() === 'ACTIVE';
    });
    const liabCount = (ccRow && ccRow.used > 0 ? 1 : 0) + activeLiabs.length;

    const rangeLabel = ui.range === '6B' ? '6 Bulan' : (ui.range === '1T' ? '1 Tahun' : 'Semua');
    const reconOk = summary.Recon_Diff === 0;
    const totalPlCls = summary.Total_Gain_Loss >= 0 ? 'ff-amt-income' : 'ff-amt-expense';

    // Desktop Asset Rows
    const assetRowsHtml = activeAssets.length === 0
      ? '<tr><td colspan="7"><div class="ff-empty-state"><p>Belum ada aset investasi tercatat. Klik <strong>+ Tambah Aset</strong> untuk mulai melacak portofolio dan arus kas pasif.</p></div></td></tr>'
      : activeAssets.map(function (a) {
          const unit = FF.safeNum(a.Unit, 0);
          const hBeli = FF.safeNum(a.Harga_Beli_Rata, 0);
          const hSk = FF.safeNum(a.Harga_Sekarang, 0);
          const nilai = unit > 0 ? unit * hSk : FF.safeNum(a.Nilai_Saat_Ini, 0);
          const modal = unit > 0 ? unit * hBeli : FF.safeNum(a.Modal_Beli, 0);
          const pl = Math.round(nilai - modal);
          const plPct = modal > 0 ? Number(((pl / modal) * 100).toFixed(1)) : 0;
          const yld = Math.max(0, Math.round(FF.safeNum(a.Est_Yield_Bln_Net, 0)));
          const cf = String(a.Tipe_Cashflow || FF.inferAssetCashflow(a.Jenis, a.Kelas_Aset));
          const stale = daysSince(a.Tgl_Update) > 30;
          const dotColor = cf === 'Non-Yield' ? PALETTE.emas : PALETTE.yield;
          const isEdit = ui.editingAssetId === a.ID_Aset;

          if (isEdit) {
            return '<tr class="lf-inline-edit-row">' +
              '<td><strong>' + esc(a.Nama_Aset) + '</strong><div class="lf-sub">' + esc(cf) + ' • ' + esc(a.Platform || '-') + '</div></td>' +
              '<td class="num"><input type="number" step="any" min="0" id="lfEditUnit" class="lf-mini-input" value="' + esc(unit) + '"></td>' +
              '<td class="num">' + esc(hBeli.toLocaleString('id-ID')) + '</td>' +
              '<td class="num"><input type="number" step="any" min="0" id="lfEditPrice" class="lf-mini-input" value="' + esc(hSk) + '"></td>' +
              '<td class="num">' + esc(fmtRp(nilai)) + '</td>' +
              '<td class="num"><input type="number" step="any" min="0" id="lfEditYield" class="lf-mini-input" value="' + esc(yld) + '"></td>' +
              '<td class="lf-actions">' +
                '<button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-lf-action="save-inline-asset" data-id="' + esc(a.ID_Aset) + '">✓</button>' +
                '<button type="button" class="ff-btn ff-btn-ghost ff-btn-sm" data-lf-action="cancel-inline-asset">✕</button>' +
              '</td>' +
            '</tr>';
          }

          return '<tr>' +
            '<td>' +
              '<div class="lf-asset-name"><span class="lf-dot" style="background:' + dotColor + '"></span>' + esc(a.Nama_Aset) + (stale ? ' <span class="lf-badge-stale">Harga &gt;30 hr</span>' : '') + '</div>' +
              '<div class="lf-sub lf-indent">' + esc(cf) + ' • ' + esc(a.Platform || a.Kelas_Aset || a.Jenis) + '</div>' +
            '</td>' +
            '<td class="num">' + esc(unit.toLocaleString('id-ID')) + '</td>' +
            '<td class="num">' + (isHidden() ? '••••' : esc(hBeli.toLocaleString('id-ID'))) + '</td>' +
            '<td class="num">' + (isHidden() ? '••••' : esc(hSk.toLocaleString('id-ID'))) + '</td>' +
            '<td class="num"><strong>' + esc(fmtRp(nilai)) + '</strong><div class="lf-sub ' + (pl >= 0 ? 'ff-amt-income' : 'ff-amt-expense') + '">' + (pl >= 0 ? '+' : '') + esc(fmtRpShort(pl)) + ' (' + (pl >= 0 ? '+' : '') + fmtPct(plPct, 1) + ')</div></td>' +
            '<td class="num ' + (yld > 0 ? 'ff-amt-income' : '') + '"><strong>' + esc(fmtRp(yld)) + '</strong></td>' +
            '<td class="lf-actions">' +
              '<button type="button" class="lf-icon-btn" data-lf-action="edit-inline-asset" data-id="' + esc(a.ID_Aset) + '" title="Update cepat harga/unit/yield">✎</button>' +
              '<button type="button" class="lf-icon-btn is-danger" data-lf-action="delete-asset" data-id="' + esc(a.ID_Aset) + '" title="Hapus aset">✕</button>' +
            '</td>' +
          '</tr>';
        }).join('');

    // Mobile Asset Cards
    const assetCardsHtml = activeAssets.length === 0
      ? '<div class="ff-empty-state"><p>Belum ada aset investasi tercatat.</p></div>'
      : activeAssets.map(function (a) {
          const unit = FF.safeNum(a.Unit, 0);
          const nilai = unit > 0 ? unit * FF.safeNum(a.Harga_Sekarang, 0) : FF.safeNum(a.Nilai_Saat_Ini, 0);
          const modal = unit > 0 ? unit * FF.safeNum(a.Harga_Beli_Rata, 0) : FF.safeNum(a.Modal_Beli, 0);
          const pl = Math.round(nilai - modal);
          const plPct = modal > 0 ? Number(((pl / modal) * 100).toFixed(1)) : 0;
          const stale = daysSince(a.Tgl_Update) > 30;
          const cf = String(a.Tipe_Cashflow || FF.inferAssetCashflow(a.Jenis, a.Kelas_Aset));
          const dotColor = cf === 'Non-Yield' ? PALETTE.emas : PALETTE.yield;
          const isUnitGr = String(a.Jenis || '').toLowerCase().indexOf('emas') !== -1;
          return '<div class="lf-mobile-card">' +
            '<div class="lf-mc-head">' +
              '<div><div class="lf-asset-name"><span class="lf-dot" style="background:' + dotColor + '"></span>' + esc(a.Nama_Aset) + (stale ? ' <span class="lf-badge-stale">Harga &gt;30 hr</span>' : '') + '</div><div class="lf-sub lf-indent">' + esc(cf) + ' • ' + esc(a.Platform || 'Lindung Nilai') + '</div></div>' +
              '<div class="lf-mc-right"><strong>' + esc(fmtRp(nilai)) + '</strong><div class="lf-sub ' + (pl >= 0 ? 'ff-amt-income' : 'ff-amt-expense') + '">' + (pl >= 0 ? '+' : '') + esc(fmtRpShort(pl)) + ' (' + (pl >= 0 ? '+' : '') + fmtPct(plPct, 1) + ')</div></div>' +
            '</div>' +
            '<div class="lf-mc-foot">' +
              '<span class="lf-sub">' + esc(unit.toLocaleString('id-ID')) + (isUnitGr ? ' gr' : ' unit') + ' • Yield ' + esc(fmtRpShort(a.Est_Yield_Bln_Net || 0)) + '/bln</span>' +
              '<div class="lf-actions">' +
                '<button type="button" class="lf-icon-btn" data-lf-action="edit-inline-asset" data-id="' + esc(a.ID_Aset) + '">✎</button>' +
                '<button type="button" class="lf-icon-btn is-danger" data-lf-action="delete-asset" data-id="' + esc(a.ID_Aset) + '">✕</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        }).join('');

    // Liability Rows (Desktop & Mobile)
    let liabRowsHtml = '';
    let liabCardsHtml = '';
    if (ccRow && ccRow.used > 0) {
      liabRowsHtml += '<tr>' +
        '<td><div class="lf-asset-name"><span class="lf-swatch lf-swatch-cc"></span>' + esc(ccRow.nama) + '</div><div class="lf-sub"><span class="lf-chip-auto">Otomatis Akun</span></div></td>' +
        '<td><div class="lf-sub">Limit terpakai</div><div class="lf-sub">Jatuh tempo tgl ' + esc(ccRow.dueDay) + '</div></td>' +
        '<td class="num lf-val-liab"><strong>' + esc(fmtRp(ccRow.used)) + '</strong></td>' +
        '<td class="num"><div>Sesuai tagihan</div><div class="lf-sub">Bunga sesuai tenor</div></td>' +
        '<td class="lf-actions"><button type="button" class="lf-btn-pay" data-lf-action="pay-cc" data-nama="' + esc(ccRow.nama) + '" data-nom="' + esc(ccRow.used) + '">Bayar</button></td>' +
      '</tr>';
      liabCardsHtml += '<div class="lf-mobile-card">' +
        '<div class="lf-mc-head"><div><div class="lf-asset-name"><span class="lf-swatch lf-swatch-cc"></span>' + esc(ccRow.nama) + '</div><div class="lf-sub">Otomatis Akun • Jatuh tempo tgl ' + esc(ccRow.dueDay) + '</div></div><strong class="lf-val-liab">' + esc(fmtRp(ccRow.used)) + '</strong></div>' +
        '<div class="lf-mc-foot"><span class="lf-sub">Limit terpakai</span><button type="button" class="lf-btn-pay" data-lf-action="pay-cc" data-nama="' + esc(ccRow.nama) + '" data-nom="' + esc(ccRow.used) + '">Bayar</button></div>' +
      '</div>';
    }
    activeLiabs.forEach(function (l) {
      const pokok = Math.max(0, FF.safeNum(l.Pokok_Awal, 0));
      const sisa = Math.max(0, FF.safeNum(l.Sisa_Pokok, 0));
      const lunasPct = pokok > 0 ? Math.min(100, Math.max(0, Math.round(((pokok - sisa) / pokok) * 100))) : 0;
      liabRowsHtml += '<tr>' +
        '<td><div class="lf-asset-name"><span class="lf-swatch" style="background:' + PALETTE.cicilan + '"></span>' + esc(l.Nama) + '</div><div class="lf-sub">' + esc(String(l.Kategori || '').replace(/_/g, ' ')) + ' • Jatuh tempo tgl ' + esc(l.Tgl_Jatuh_Tempo || '15') + '</div></td>' +
        '<td><div class="lf-sub">Awal ' + esc(fmtRpShort(pokok)) + ' (' + lunasPct + '% lunas)</div><div class="lf-liab-prog"><span style="width:' + lunasPct + '%"></span></div></td>' +
        '<td class="num"><strong>' + esc(fmtRp(sisa)) + '</strong></td>' +
        '<td class="num"><strong>' + esc(fmtRpShort(l.Cicilan_Bulanan)) + '/bln</strong><div class="lf-sub">' + esc(l.Bunga_Pct_Thn || 0) + '%/thn • Sisa ~' + esc(l.Tenor_Sisa_Bln || 0) + ' bln</div></td>' +
        '<td class="lf-actions">' +
          '<button type="button" class="lf-btn-pay" data-lf-action="pay-liab" data-id="' + esc(l.ID_Liabilitas) + '" data-nama="' + esc(l.Nama) + '" data-nom="' + esc(l.Cicilan_Bulanan) + '">Bayar</button>' +
          '<button type="button" class="lf-icon-btn" data-lf-action="edit-liab" data-id="' + esc(l.ID_Liabilitas) + '" title="Edit">✎</button>' +
          '<button type="button" class="lf-icon-btn is-danger" data-lf-action="delete-liab" data-id="' + esc(l.ID_Liabilitas) + '" title="Hapus">✕</button>' +
        '</td>' +
      '</tr>';
      liabCardsHtml += '<div class="lf-mobile-card">' +
        '<div class="lf-mc-head"><div><div class="lf-asset-name"><span class="lf-swatch" style="background:' + PALETTE.cicilan + '"></span>' + esc(l.Nama) + '</div><div class="lf-sub">Awal ' + esc(fmtRpShort(pokok)) + ' (' + lunasPct + '% lunas)</div></div><strong>' + esc(fmtRp(sisa)) + '</strong></div>' +
        '<div class="lf-liab-prog"><span style="width:' + lunasPct + '%"></span></div>' +
        '<div class="lf-mc-foot"><span class="lf-sub">' + esc(fmtRpShort(l.Cicilan_Bulanan)) + '/bln • ' + esc(l.Bunga_Pct_Thn || 0) + '%/thn</span><div class="lf-actions"><button type="button" class="lf-btn-pay" data-lf-action="pay-liab" data-nama="' + esc(l.Nama) + '" data-nom="' + esc(l.Cicilan_Bulanan) + '">Bayar</button><button type="button" class="lf-icon-btn" data-lf-action="edit-liab" data-id="' + esc(l.ID_Liabilitas) + '">✎</button><button type="button" class="lf-icon-btn is-danger" data-lf-action="delete-liab" data-id="' + esc(l.ID_Liabilitas) + '">✕</button></div></div>' +
      '</div>';
    });
    if (!liabRowsHtml) {
      liabRowsHtml = '<tr><td colspan="5"><div class="ff-empty-state"><p>Tidak ada utang aktif. Neraca bebas liabilitas!</p></div></td></tr>';
      liabCardsHtml = '<div class="ff-empty-state"><p>Tidak ada utang aktif. Neraca bebas liabilitas!</p></div>';
    }

    container.innerHTML =
      '<div class="lf-v2">' +
        // HEADER
        '<div class="lf-header">' +
          '<div class="lf-header-left">' +
            '<div>' +
              '<div class="lf-title-row">' +
                '<h1 class="ff-view-title"><span class="lf-desk">Portofolio &amp; Investasi</span><span class="lf-mob">Portofolio</span></h1>' +
                '<span class="lf-mode-pill ' + (isDemo ? 'is-demo' : 'is-live') + '">● ' + (isDemo ? 'DEMO MODE' : 'LIVE MODE') + '</span>' +
              '</div>' +
              '<p class="lf-subtitle"><span class="lf-desk">Ringkasan kekayaan bersih, alur kas Kiyosaki, dan kewajiban aktif</span><span class="lf-mob">' + esc(formatPeriodeLabel(summary.Periode, false)) + ' • Ketuk (i) untuk rumus</span></p>' +
            '</div>' +
          '</div>' +
          '<div class="lf-header-actions">' +
            '<button type="button" class="lf-btn-ghost" data-lf-action="toggle-privacy" title="Mode Privasi"><span class="lf-desk">' + (isHidden() ? '◉ Tampilkan' : '◉ Sembunyikan') + '</span><span class="lf-mob">◉</span></button>' +
            '<button type="button" class="lf-btn-ghost" data-lf-action="refresh" title="Refresh Harga"><span class="lf-desk">↻ Refresh Harga</span><span class="lf-mob">↻</span></button>' +
            '<button type="button" class="lf-btn-emerald lf-desk-only-flex" data-lf-action="save-snapshot">▣ Simpan Snapshot</button>' +
          '</div>' +
        '</div>' +

        // BARIS 1: 4 KARTU KPI (Left accent bar + Full-width bottom badge)
        '<div class="lf-kpi-grid">' +
          '<article class="lf-kpi-card is-accent-green">' +
            '<div class="lf-kpi-head"><span>TOTAL ASET</span>' + infoIconHtml('aset', 'Kas Cair (selain Kartu Kredit) + Nilai Investasi Aktif.') + '</div>' +
            '<div class="lf-kpi-val"><span class="lf-desk">' + esc(fmtRp(summary.Total_Aset)) + '</span><span class="lf-mob">' + esc(fmtRpShort(summary.Total_Aset, 1)) + '</span></div>' +
            '<div class="lf-kpi-sub">Kas ' + esc(fmtRpShort(summary.Kas_Cair)) + ' • Inv ' + esc(fmtRpShort(summary.Total_Invest)) + '</div>' +
            '<span class="lf-kpi-badge ' + runwayCls + '">Runway ' + (summary.Runway_Bln === null ? '—' : summary.Runway_Bln.toFixed(2).replace('.', ',') + ' bln') + esc(runwayNote) + '</span>' +
          '</article>' +
          '<article class="lf-kpi-card is-accent-red">' +
            '<div class="lf-kpi-head"><span><span class="lf-desk">TOTAL </span>LIABILITAS</span>' + infoIconHtml('liab', 'Saldo negatif Kartu Kredit + Sisa Pokok Daftar Liabilitas. Tagihan rutin Pending tidak dihitung ganda.') + '</div>' +
            '<div class="lf-kpi-val lf-val-liab"><span class="lf-desk">' + esc(fmtRp(summary.Total_Liabilitas)) + '</span><span class="lf-mob">' + esc(fmtRpShort(summary.Total_Liabilitas, 1)) + '</span></div>' +
            '<div class="lf-kpi-sub">CC ' + esc(fmtRpShort(summary.Liab_CC)) + ' • Cicil ' + esc(fmtRpShort(summary.Liab_Cicilan)) + '</div>' +
            '<span class="lf-kpi-badge ' + dsrCls + '">DSR ' + fmtPct(summary.DSR_Pct, 1) + esc(dsrLabel) + '</span>' +
          '</article>' +
          '<article class="lf-kpi-card is-accent-emerald">' +
            '<div class="lf-kpi-head"><span>NET WORTH<span class="lf-desk"> (KEKAYAAN BERSIH)</span></span>' + infoIconHtml('nw', 'Total Aset dikurangi Total Liabilitas.') + '</div>' +
            '<div class="lf-kpi-val ' + (summary.Net_Worth < 0 ? 'ff-amt-expense' : 'lf-val-emerald') + '"><span class="lf-desk">' + esc(fmtRp(summary.Net_Worth)) + '</span><span class="lf-mob">' + esc(fmtRpShort(summary.Net_Worth, 1)) + '</span></div>' +
            '<div class="lf-kpi-sub">Aset − Liabilitas</div>' +
            '<span class="lf-kpi-badge ' + (summary.Surplus >= 0 ? 'is-good' : 'is-bad') + '">Savings ' + fmtPct(summary.Savings_Rate_Pct, 1) + '<span class="lf-desk">&nbsp;• ' + (summary.Surplus >= 0 ? '+' : '') + esc(fmtRpShort(summary.Surplus)) + '/bln</span></span>' +
          '</article>' +
          '<article class="lf-kpi-card is-accent-' + (dtaCls === 'is-bad' ? 'red' : (dtaCls === 'is-warn' ? 'amber' : 'emerald')) + '">' +
            '<div class="lf-kpi-head"><span>DEBT-TO-ASSET<span class="lf-desk"> RATIO</span></span>' + infoIconHtml('dta', 'Total Liabilitas ÷ Total Aset × 100%. Hijau <30%, Kuning 30–50%, Merah >50%.') + '</div>' +
            '<div class="lf-kpi-val ' + (dtaCls === 'is-good' ? 'lf-val-emerald' : (dtaCls === 'is-bad' ? 'ff-amt-expense' : '')) + '">' + (summary.DTA_Pct === null ? '—' : fmtPct(summary.DTA_Pct, 1)) + '</div>' +
            '<div class="lf-kpi-sub">Batas Aman &lt; 30%' + (dtaWord ? ' • ' + dtaWord : '') + '</div>' +
            '<span class="lf-kpi-badge ' + dtaCls + '"><span class="lf-desk">&lt;30% Hijau | 30–50% Kuning | &gt;50% Merah</span><span class="lf-mob">● ' + (dtaWord || '—') + '</span></span>' +
          '</article>' +
        '</div>' +

        // BARIS 2: HERO CHART TREN NERACA
        '<section class="lf-card lf-hero-card">' +
          '<div class="lf-card-head">' +
            '<div>' +
              '<div class="lf-card-title-wrap"><h3>Tren Neraca (' + (ui.range === '6B' ? '<span class="lf-desk">6 Bulan</span><span class="lf-mob">6 Bln</span>' : rangeLabel) + ')</h3>' + infoIconHtml('trend', 'Batang atas: aset (biru kas, hijau yield, amber emas). Batang bawah: liabilitas (magenta arsir CC, merah tua cicilan). Garis: Net Worth.') + '</div>' +
              '<p class="lf-card-sub lf-desk">Posisi akhir tiap bulan • Periode tersimpan otomatis sesuai WITA</p>' +
            '</div>' +
            '<div class="lf-pill-group">' +
              '<button type="button" class="lf-pill ' + (ui.range === '6B' ? 'is-active' : '') + '" data-lf-range="6B"><span class="lf-desk">6 Bln</span><span class="lf-mob">6B</span></button>' +
              '<button type="button" class="lf-pill ' + (ui.range === '1T' ? 'is-active' : '') + '" data-lf-range="1T"><span class="lf-desk">1 Thn</span><span class="lf-mob">1T</span></button>' +
              '<button type="button" class="lf-pill ' + (ui.range === 'ALL' ? 'is-active' : '') + '" data-lf-range="ALL"><span class="lf-desk">Semua</span><span class="lf-mob">All</span></button>' +
            '</div>' +
          '</div>' +
          '<div class="lf-chart-box lf-chart-hero"><canvas id="lfTrendChart"></canvas></div>' +
          '<p class="lf-chart-note lf-mob">Ketuk batang untuk detail nominal • Kas / Yield / Emas / CC / Cicil</p>' +
          (totalSnapsAll <= 1 ? '<p class="lf-chart-note">Garis tren terbentuk otomatis mulai bulan ke-2 setelah snapshot bulanan tersimpan.</p>' : '') +
          '<div class="lf-mob-snap-wrap"><button type="button" class="lf-btn-emerald lf-w-full" data-lf-action="save-snapshot">▣ Simpan Snapshot Bulan Ini</button></div>' +
        '</section>' +

        // BARIS 3: KOMPOSISI + PETA ALUR KAS
        '<div class="lf-grid-2">' +
          // KIRI: KOMPOSISI ASET VS LIABILITAS
          '<section class="lf-card">' +
            '<div class="lf-card-head">' +
              '<div>' +
                '<div class="lf-card-title-wrap"><h3>Komposisi Aset vs Liabilitas</h3>' + infoIconHtml('comp', 'Perbandingan struktur aset terhadap liabilitas atau target alokasi rebalancing pribadi.') + '</div>' +
                '<p class="lf-card-sub">Emas dipisahkan sebagai lindung nilai (bukan arus kas rutin)</p>' +
              '</div>' +
              '<div class="lf-pill-group">' +
                '<button type="button" class="lf-pill ' + (ui.compMode === 'current' ? 'is-active' : '') + '" data-lf-comp="current">Saat Ini</button>' +
                '<button type="button" class="lf-pill ' + (ui.compMode === 'target' ? 'is-active' : '') + '" data-lf-comp="target">vs Target</button>' +
              '</div>' +
            '</div>' +
            (ui.compMode === 'current'
              ? '<div class="lf-comp-bars">' +
                  '<div class="lf-comp-row">' +
                    '<span class="lf-comp-lbl">Total Aset</span>' +
                    '<div class="lf-comp-track">' +
                      '<div class="lf-comp-stack" style="width:' + asetBarWidth + '%">' +
                        (kasPct > 0 ? '<div class="lf-seg is-kas" style="width:' + kasPct + '%">' + (kasPct >= 14 ? 'Kas ' + kasPct + '%' : kasPct + '%') + '</div>' : '') +
                        (yldPct > 0 ? '<div class="lf-seg is-yield" style="width:' + yldPct + '%">' + (yldPct >= 18 ? 'Arus Kas ' + yldPct + '%' : yldPct + '%') + '</div>' : '') +
                        (emsPct > 0 ? '<div class="lf-seg is-emas" style="width:' + emsPct + '%">' + (emsPct >= 12 ? emsPct + '%' : '') + '</div>' : '') +
                      '</div>' +
                      '<span class="lf-comp-val">' + esc(fmtRpShort(totA)) + '</span>' +
                    '</div>' +
                  '</div>' +
                  '<div class="lf-comp-row">' +
                    '<span class="lf-comp-lbl">Liabilitas</span>' +
                    '<div class="lf-comp-track">' +
                      (totL > 0
                        ? '<div class="lf-comp-stack" style="width:' + liabBarWidth + '%">' +
                            (summary.Liab_CC > 0 ? '<div class="lf-seg is-cc" style="width:' + ccShareOfLiab + '%"></div>' : '') +
                            (summary.Liab_Cicilan > 0 ? '<div class="lf-seg is-cicil" style="width:' + cicilShareOfLiab + '%"></div>' : '') +
                          '</div>'
                        : '') +
                      '<span class="lf-comp-val lf-val-liab">' + esc(fmtRpShort(totL)) + ' • DTA ' + (summary.DTA_Pct === null ? '—' : fmtPct(summary.DTA_Pct, 1)) + (dtaWord ? ' (' + dtaWord + ')' : '') + '</span>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="lf-comp-legend">' +
                  '<span><i style="background:' + PALETTE.kas + '"></i>Kas Cair: ' + esc(fmtRpShort(summary.Kas_Cair)) + ' (' + kasPct + '%)</span>' +
                  '<span><i style="background:' + PALETTE.yield + '"></i>Arus Kas (Yield): ' + esc(fmtRpShort(summary.Invest_Yield)) + ' (' + yldPct + '%)</span>' +
                  '<span><i style="background:' + PALETTE.emas + '"></i>Emas/Non-Yield: ' + esc(fmtRpShort(summary.Invest_NonYield)) + ' (' + emsPct + '%)</span>' +
                  '<span><i class="lf-swatch-cc"></i>CC / PayLater: ' + esc(fmtRpShort(summary.Liab_CC)) + ' (Arsir)</span>' +
                  '<span><i style="background:' + PALETTE.cicilan + '"></i>Cicilan / Utang: ' + esc(fmtRpShort(summary.Liab_Cicilan)) + '</span>' +
                '</div>'
              : '<div class="lf-comp-bars">' +
                  '<div class="lf-comp-row"><span class="lf-comp-lbl">Saat Ini</span><div class="lf-comp-track"><div class="lf-comp-stack" style="width:100%">' +
                    '<div class="lf-seg is-kas" style="width:' + kasPct + '%">' + kasPct + '%</div>' +
                    '<div class="lf-seg is-yield" style="width:' + yldPct + '%">' + yldPct + '%</div>' +
                    '<div class="lf-seg is-emas" style="width:' + emsPct + '%">' + emsPct + '%</div>' +
                  '</div></div></div>' +
                  '<div class="lf-comp-row"><span class="lf-comp-lbl">Target</span><div class="lf-comp-track"><div class="lf-comp-stack" style="width:100%">' +
                    '<div class="lf-seg is-kas" style="width:' + tKas + '%">' + tKas + '%</div>' +
                    '<div class="lf-seg is-yield" style="width:' + tYld + '%">' + tYld + '%</div>' +
                    '<div class="lf-seg is-emas" style="width:' + tEms + '%">' + tEms + '%</div>' +
                  '</div></div></div>' +
                '</div>' +
                '<div class="lf-target-edit">' +
                  '<label>Kas % <input type="number" min="0" max="100" id="lfTargetKas" value="' + tKas + '"></label>' +
                  '<label>Yield % <input type="number" min="0" max="100" id="lfTargetYield" value="' + tYld + '"></label>' +
                  '<label>Emas % <input type="number" min="0" max="100" id="lfTargetEmas" value="' + tEms + '"></label>' +
                  '<button type="button" class="lf-btn-emerald" data-lf-action="save-targets">Simpan Target</button>' +
                '</div>') +
          '</section>' +

          // KANAN: PETA ALUR KAS (PRINSIP KIYOSAKI) — DESKTOP + MOBILE VERTIKAL
          '<section class="lf-card">' +
            '<div class="lf-card-head">' +
              '<div class="lf-card-title-wrap"><h3><span class="lf-desk">Peta Alur Kas (Prinsip Kiyosaki)</span><span class="lf-mob">Alur Kas Kiyosaki (Vertikal)</span></h3>' + infoIconHtml('kiyosaki', 'Aset menghasilkan arus kas pasif, liabilitas memicu arus keluar. Surplus dipisahkan agar rekonsiliasi selalu klop 0 selisih.') + '</div>' +
              '<span class="lf-recon-badge ' + (reconOk ? 'is-ok' : 'is-bad') + '">✓ Terekonsiliasi: ' + fmtJt(summary.Total_Income, 2) + ' = ' + fmtJt(summary.Expense_Total, 2) + ' + ' + fmtJt(summary.Surplus, 2) + '</span>' +
            '</div>' +

            // Desktop 2x2 + Surplus Loop
            '<div class="lf-kiyosaki-desk">' +
              '<div class="lf-k-node is-income"><span>PEMASUKAN (INCOME)</span><small>Aktif: ' + esc(fmtRp(summary.Income_Aktif)) + '</small><small>Pasif: ' + esc(fmtRp(summary.Income_Pasif)) + '</small><strong>Total: ' + esc(fmtRp(summary.Total_Income)) + '</strong></div>' +
              '<div class="lf-k-harrow"><span>Belanja</span><em>→</em></div>' +
              '<div class="lf-k-node is-expense"><span>PENGELUARAN (EXPENSE)</span><small>Rutin &amp; Hidup: ' + esc(fmtRp(summary.Expense_Rutin_Hidup)) + '</small><small>Cicilan: ' + esc(fmtRp(summary.Total_Cicilan_Bulanan)) + '</small><strong>Total: ' + esc(fmtRp(summary.Expense_Total)) + '</strong></div>' +
              '<div class="lf-k-harrow"><span>Sisa</span><em>→</em></div>' +
              '<div class="lf-k-node is-surplus"><span>SURPLUS</span><strong>' + (summary.Surplus >= 0 ? '+' : '') + esc(fmtRp(summary.Surplus)) + '</strong><small>Savings Rate: ' + fmtPct(summary.Savings_Rate_Pct, 1) + '</small></div>' +

              '<div class="lf-k-varrow is-green"><span>↑</span><b class="lf-k-pill is-green">Yield: +' + esc(fmtRpShort(summary.Income_Pasif)) + '/bln</b></div>' +
              '<div></div>' +
              '<div class="lf-k-varrow is-red"><span>↑</span><b class="lf-k-pill is-red">Arus Keluar −' + esc(fmtRpShort(summary.Total_Cicilan_Bulanan)) + '/bln</b></div>' +
              '<div></div>' +
              '<div class="lf-k-loop-arrow"><span>↓</span></div>' +

              '<div class="lf-k-node is-asset"><span>ASET (' + esc(fmtRpShort(summary.Total_Aset)) + ')</span><small>Kas ' + esc(fmtRpShort(summary.Kas_Cair)) + ' • Yield ' + esc(fmtRpShort(summary.Invest_Yield)) + '</small><small>Emas (Lindung Nilai): ' + esc(fmtRpShort(summary.Invest_NonYield)) + '</small></div>' +
              '<div></div>' +
              '<div class="lf-k-node is-liab"><span>LIABILITAS (' + esc(fmtRpShort(summary.Total_Liabilitas)) + ')</span><small>CC / PayLater: ' + esc(fmtRpShort(summary.Liab_CC)) + '</small><small>Cicilan: ' + esc(fmtRpShort(summary.Liab_Cicilan)) + '</small></div>' +
              '<div class="lf-k-harrow is-return"><em>←</em></div>' +
              '<div class="lf-k-feedback">↺ Alokasi Surplus ke Aset (' + (summary.Surplus >= 0 ? '+' : '') + esc(fmtRpShort(summary.Surplus)) + '/bln)</div>' +
            '</div>' +

            // Mobile Vertical Stack with Right Return Loop
            '<div class="lf-kiyosaki-mob">' +
              '<div class="lf-km-stack">' +
                '<div class="lf-k-node is-asset"><span>1. ASET (' + esc(fmtRp(summary.Total_Aset)) + ')</span><small>Kas ' + esc(fmtRpShort(summary.Kas_Cair)) + ' • Yield ' + esc(fmtRpShort(summary.Invest_Yield)) + '</small><small>Emas (Lindung Nilai): ' + esc(fmtRpShort(summary.Invest_NonYield)) + '</small></div>' +
                '<div class="lf-km-arrow">↓ <b class="lf-k-pill is-green">+' + esc(fmtRpShort(summary.Income_Pasif)) + '/bln (Yield)</b></div>' +
                '<div class="lf-k-node is-income"><span>2. PEMASUKAN (' + esc(fmtRp(summary.Total_Income)) + ')</span><small>Aktif: ' + esc(fmtRp(summary.Income_Aktif)) + '</small><small>Pasif: ' + esc(fmtRp(summary.Income_Pasif)) + '</small></div>' +
                '<div class="lf-km-arrow">↓ <small>Belanja &amp; Cicilan</small></div>' +
                '<div class="lf-k-node is-expense"><span>3. PENGELUARAN (' + esc(fmtRp(summary.Expense_Total)) + ')</span><small>Rutin: ' + esc(fmtRp(summary.Expense_Rutin_Hidup)) + '</small><small>Cicilan: ' + esc(fmtRp(summary.Total_Cicilan_Bulanan)) + '</small></div>' +
                '<div class="lf-km-arrow">↑ <b class="lf-k-pill is-red">Arus Keluar −' + esc(fmtRpShort(summary.Total_Cicilan_Bulanan)) + '/bln</b></div>' +
                '<div class="lf-k-node is-liab"><span>4. LIABILITAS (' + esc(fmtRp(summary.Total_Liabilitas)) + ')</span><small>CC / PayLater: ' + esc(fmtRp(summary.Liab_CC)) + '</small><small>Cicilan: ' + esc(fmtRp(summary.Liab_Cicilan)) + '</small></div>' +
              '</div>' +
              '<div class="lf-km-loop"><span>Surplus<br>+' + esc(fmtRpShort(summary.Surplus).replace('Rp ', '')) + '<br>↺ Aset</span></div>' +
            '</div>' +
          '</section>' +
        '</div>' +

        // BARIS 4: RASIO KEBEBASAN FINANSIAL (SIDE-BY-SIDE HONEST SCALE + ZOOM)
        '<section class="lf-card">' +
          '<div class="lf-card-head">' +
            '<div class="lf-ff-head-left">' +
              '<div class="lf-card-title-wrap"><h3><span class="lf-desk">Rasio Kebebasan Finansial</span><span class="lf-mob">Kebebasan Finansial (Zoom 0–' + zoomMax + '%)</span></h3>' + infoIconHtml('ff', 'Income Pasif per bulan dibagi basis pengeluaran bulanan. Bar utama selalu jujur skala 0–100%.') + '</div>' +
              '<div class="lf-pill-group lf-desk-only-flex">' +
                '<button type="button" class="lf-pill ' + (ui.ffBasis === 'current' ? 'is-active' : '') + '" data-lf-ffbasis="current">Bln Ini</button>' +
                '<button type="button" class="lf-pill ' + (ui.ffBasis === 'avg3' ? 'is-active' : '') + '" data-lf-ffbasis="avg3">Rata² 3 Bln</button>' +
              '</div>' +
            '</div>' +
            '<div class="lf-ff-meta lf-desk-only-flex">' +
              'Pasif: <strong>' + esc(fmtRp(summary.Income_Pasif)) + '/bln</strong> • Target: <strong>' + esc(fmtRp(expBasis)) + '/bln</strong> • Gap: <strong>+' + esc(fmtRp(ffGap)) + '/bln</strong> • Est. Target Aset (yield <input type="number" step="0.5" min="1" max="30" id="lfYieldInput" class="lf-inline-num" value="' + yieldPctThn + '">% net): <strong>' + esc(fmtRpShort(targetAset)) + '</strong>' +
              ' <button type="button" class="lf-mini-save" data-lf-action="save-yield">Set</button>' +
            '</div>' +
          '</div>' +
          '<div class="lf-ff-grid">' +
            '<div class="lf-ff-main lf-desk-only-block">' +
              '<div class="lf-ff-track">' +
                '<div class="lf-ff-fill" style="width:' + mainFillPct + '%"></div>' +
                '<div class="lf-ff-needle" style="left:' + mainFillPct + '%"><span>' + fmtPct(ffRatio, 2) + '</span></div>' +
              '</div>' +
              '<div class="lf-ff-marks"><span style="left:0%">0%</span><span style="left:11%">5% Tagihan</span><span style="left:28%">25% Pokok</span><span style="left:52%">50% Lean FIRE</span><span style="left:100%">100% Bebas</span></div>' +
            '</div>' +
            '<div class="lf-ff-zoom">' +
              '<div class="lf-ff-zoom-lbl"><span class="lf-desk">Zoom Skala Awal (0–' + zoomMax + '%)</span><span class="lf-mob lf-val-emerald">Pasif ' + esc(fmtRpShort(summary.Income_Pasif)) + ' ÷ Target ' + esc(fmtRpShort(expBasis)) + ' = ' + fmtPct(ffRatio, 2) + '</span></div>' +
              '<div class="lf-ff-track is-zoom"><div class="lf-ff-fill is-zoom" style="width:' + zoomFillPct + '%"></div><span class="lf-ff-zoom-txt">' + fmtPct(ffRatio, 2) + ' (jujur skala)</span></div>' +
              '<div class="lf-ff-marks"><span style="left:0%">0%</span><span style="left:25%">' + (zoomMax * 0.25) + '%</span><span style="left:50%">' + (zoomMax * 0.5) + '%</span><span style="left:75%">' + (zoomMax * 0.75) + '%</span><span style="left:100%">' + zoomMax + '%</span></div>' +
              '<p class="lf-chart-note lf-mob">Gap +' + esc(fmtRpShort(ffGap)) + '/bln • Est. Target Aset: ' + esc(fmtRpShort(targetAset)) + '</p>' +
            '</div>' +
          '</div>' +
        '</section>' +

        // BARIS 5: DUA PANEL DETAIL (PORTOFOLIO & LIABILITAS)
        '<div class="lf-mob-tab-bar">' +
          '<button type="button" class="lf-tab-btn ' + (ui.mobileTab === 'assets' ? 'is-active' : '') + '" data-lf-mobtab="assets">Aset Investasi (' + activeAssets.length + ')</button>' +
          '<button type="button" class="lf-tab-btn ' + (ui.mobileTab === 'liab' ? 'is-active' : '') + '" data-lf-mobtab="liab">Liabilitas (' + liabCount + ')</button>' +
        '</div>' +
        '<div class="lf-detail-grid">' +
          '<section class="lf-card lf-panel-assets ' + (ui.mobileTab === 'assets' ? 'is-mob-active' : '') + '">' +
            '<div class="lf-card-head">' +
              '<div><div class="lf-card-title-wrap"><h3>Portofolio Aset Investasi</h3>' + infoIconHtml('assets', 'Daftar seluruh aset investasi aktif beserta estimasi yield bersih bulanan setelah pajak.') + '</div><div class="lf-sub">Diperbarui: ' + esc(latestUpdate) + ' • Modal: ' + esc(fmtRp(summary.Total_Modal)) + ' • Unrealized P/L: <span class="' + totalPlCls + '">' + (summary.Total_Gain_Loss >= 0 ? '+' : '') + esc(fmtRp(summary.Total_Gain_Loss)) + ' (' + fmtPct(summary.Total_Gain_Loss_Pct, 1) + ')</span></div></div>' +
              '<button type="button" class="lf-btn-emerald lf-desk-only-flex" data-lf-action="add-asset">+ Tambah Aset</button>' +
            '</div>' +
            '<div class="lf-table-wrap lf-desk-only-block">' +
              '<table class="lf-table"><thead><tr><th>Aset / Tipe Cashflow</th><th class="num">Unit</th><th class="num">Beli Avg</th><th class="num">Harga Skrg</th><th class="num">Nilai &amp; P/L</th><th class="num">Yield/Bln*</th><th>Aksi</th></tr></thead>' +
              '<tbody>' + assetRowsHtml + '</tbody>' +
              '<tfoot><tr class="lf-total-green"><td colspan="4"><strong>TOTAL INVESTASI (Modal: ' + esc(fmtRp(summary.Total_Modal)) + ')</strong></td><td class="num"><strong>' + esc(fmtRp(summary.Total_Invest)) + ' (+' + fmtPct(summary.Total_Gain_Loss_Pct, 1) + ')</strong></td><td class="num ff-amt-income"><strong>' + esc(fmtRp(summary.Income_Pasif)) + '</strong></td><td></td></tr></tfoot></table>' +
            '</div>' +
            '<div class="lf-mob-cards">' + assetCardsHtml + '<button type="button" class="lf-btn-emerald lf-w-full" data-lf-action="add-asset">+ Tambah Aset Baru</button></div>' +
            '<p class="lf-footnote">*Estimasi bersih setelah pajak, disetahunkan ÷ 12</p>' +
          '</section>' +

          '<section class="lf-card lf-panel-liab ' + (ui.mobileTab === 'liab' ? 'is-mob-active' : '') + '">' +
            '<div class="lf-card-head">' +
              '<div><div class="lf-card-title-wrap"><h3>Daftar Liabilitas</h3>' + infoIconHtml('liabs', 'Kewajiban CC/PayLater otomatis dari Daftar Akun dan cicilan aktif dari Daftar_Liabilitas.') + '</div><div class="lf-sub">Total Cicilan: ' + esc(fmtRp(summary.Total_Cicilan_Bulanan)) + '/bln • DSR: ' + fmtPct(summary.DSR_Pct, 1) + esc(dsrLabel) + '</div></div>' +
              '<button type="button" class="lf-btn-crimson lf-desk-only-flex" data-lf-action="add-liab">+ Tambah Utang</button>' +
            '</div>' +
            '<div class="lf-table-wrap lf-desk-only-block">' +
              '<table class="lf-table"><thead><tr><th>Utang / Sumber</th><th>Pokok &amp; Lunas</th><th class="num">Sisa Pokok</th><th class="num">Cicilan / Bunga</th><th>Aksi</th></tr></thead>' +
              '<tbody>' + liabRowsHtml + '</tbody>' +
              '<tfoot><tr class="lf-total-red"><td colspan="2"><strong>TOTAL LIABILITAS</strong></td><td class="num"><strong>' + esc(fmtRp(summary.Total_Liabilitas)) + '</strong></td><td class="num lf-val-liab"><strong>' + esc(fmtRpShort(summary.Total_Cicilan_Bulanan)) + '/bln</strong></td><td><button type="button" class="lf-btn-strategy" data-lf-action="open-strategy">Strategi</button></td></tr></tfoot></table>' +
            '</div>' +
            '<div class="lf-mob-cards">' + liabCardsHtml + '<div class="lf-btn-row"><button type="button" class="lf-btn-strategy" style="flex:1" data-lf-action="open-strategy">Strategi Snowball/Avalanche</button><button type="button" class="lf-btn-crimson" style="flex:1" data-lf-action="add-liab">+ Tambah Utang</button></div></div>' +
            '<p class="lf-footnote">Strategi = Kalkulator pelunasan Snowball vs Avalanche • Jatuh tempo terpisah dari sisa pokok</p>' +
          '</section>' +
        '</div>' +
      '</div>';

    bindEvents(container, summary, activeAssets, activeLiabs);
    renderHeroAndCompCharts(summary, snaps);
  }

  function openSimpleModal(title, bodyHtml, onSubmit) {
    const existing = document.getElementById('lfV2Modal');
    if (existing) existing.remove();
    const wrap = document.createElement('div');
    wrap.id = 'lfV2Modal';
    wrap.className = 'lf-modal-backdrop';
    wrap.innerHTML =
      '<div class="lf-modal" role="dialog" aria-modal="true">' +
        '<div class="lf-modal-head"><h3>' + esc(title) + '</h3><button type="button" class="lf-icon-btn" data-lf-close>✕</button></div>' +
        '<form id="lfModalForm" class="lf-modal-body">' + bodyHtml + '</form>' +
      '</div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (ev) {
      if (ev.target === wrap || ev.target.closest('[data-lf-close]')) wrap.remove();
    });
    const form = wrap.querySelector('#lfModalForm');
    if (form && typeof onSubmit === 'function') {
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        const fd = new FormData(form);
        const ok = await onSubmit(fd, form);
        if (ok !== false) wrap.remove();
      });
    }
  }

  function simulateDebtPayoff(debts, extraMonthly, mode) {
    const list = debts.map(function (d) {
      return {
        nama: d.Nama,
        bal: Math.max(0, FF.safeNum(d.Sisa_Pokok, 0)),
        rate: Math.max(0, FF.safeNum(d.Bunga_Pct_Thn, 0)) / 100 / 12,
        pay: Math.max(10000, FF.safeNum(d.Cicilan_Bulanan, 0))
      };
    }).filter(function (d) { return d.bal > 0; });
    if (!list.length) return { months: 0, interest: 0 };

    let months = 0;
    let totalInterest = 0;
    while (months < 360 && list.some(function (d) { return d.bal > 1; })) {
      months++;
      list.forEach(function (d) {
        if (d.bal <= 0) return;
        const intr = d.bal * d.rate;
        totalInterest += intr;
        d.bal += intr;
      });
      const active = list.filter(function (d) { return d.bal > 0; });
      active.sort(function (a, b) {
        return mode === 'avalanche' ? (b.rate - a.rate) : (a.bal - b.bal);
      });
      let poolExtra = Math.max(0, extraMonthly);
      active.forEach(function (d) {
        const payAmt = Math.min(d.bal, d.pay);
        d.bal -= payAmt;
      });
      for (let i = 0; i < active.length && poolExtra > 0; i++) {
        if (active[i].bal <= 0) continue;
        const add = Math.min(active[i].bal, poolExtra);
        active[i].bal -= add;
        poolExtra -= add;
      }
    }
    return { months: months, interest: Math.round(totalInterest) };
  }

  function openStrategyModal(activeLiabs) {
    const snow = simulateDebtPayoff(activeLiabs, 500000, 'snowball');
    const aval = simulateDebtPayoff(activeLiabs, 500000, 'avalanche');
    openSimpleModal(
      'Strategi Pelunasan: Snowball vs Avalanche',
      '<p class="lf-sub">Simulasi menggunakan tambahan pembayaran <strong>Rp 500.000/bln</strong> di atas cicilan minimum saat ini.</p>' +
      '<div class="lf-strat-grid">' +
        '<div class="lf-strat-card"><h4>Snowball</h4><p class="lf-sub">Prioritas sisa pokok terkecil dulu (efek psikologis cepat lunas).</p><div class="lf-strat-stat"><span>Estimasi Lunas</span><strong>' + snow.months + ' bln</strong></div><div class="lf-strat-stat"><span>Total Bunga</span><strong>' + esc(fmtRp(snow.interest)) + '</strong></div></div>' +
        '<div class="lf-strat-card"><h4>Avalanche</h4><p class="lf-sub">Prioritas bunga tertinggi dulu (paling hemat total bunga).</p><div class="lf-strat-stat"><span>Estimasi Lunas</span><strong>' + aval.months + ' bln</strong></div><div class="lf-strat-stat"><span>Total Bunga</span><strong>' + esc(fmtRp(aval.interest)) + '</strong></div></div>' +
      '</div>' +
      '<div class="lf-modal-foot"><button type="button" class="lf-btn-emerald" data-lf-close>Tutup</button></div>',
      null
    );
  }

  function openAddAssetModal() {
    openSimpleModal(
      'Tambah Aset Investasi',
      '<div class="lf-form-grid">' +
        '<label>Nama Aset <input name="Nama_Aset" required placeholder="mis. RDPU Sucorinvest"></label>' +
        '<label>Jenis <select name="Jenis"><option>Reksadana</option><option>Saham</option><option>Obligasi</option><option>Deposito</option><option>Emas</option><option>Kripto</option><option>Lainnya</option></select></label>' +
        '<label>Platform <input name="Platform" placeholder="mis. Bibit, Stockbit, Pegadaian"></label>' +
        '<label>Tipe Cashflow <select name="Tipe_Cashflow"><option value="Akumulasi NAB">Akumulasi NAB</option><option value="Yield Tunai">Yield Tunai</option><option value="Non-Yield">Non-Yield</option></select></label>' +
        '<label>Unit <input name="Unit" type="number" step="any" min="0" required value="1"></label>' +
        '<label>Harga Beli Rata-rata <input name="Harga_Beli_Rata" type="number" step="any" min="0" required value="0"></label>' +
        '<label>Harga Sekarang <input name="Harga_Sekarang" type="number" step="any" min="0" required value="0"></label>' +
        '<label>Est. Yield Net/Bln (Rp) <input name="Est_Yield_Bln_Net" type="number" step="1" min="0" value="0"></label>' +
      '</div>' +
      '<div class="lf-modal-foot"><button type="button" class="lf-btn-ghost" data-lf-close>Batal</button><button type="submit" class="lf-btn-emerald">Simpan Aset</button></div>',
      async function (fd) {
        const res = await FF.apiPost('SAVE_ASSET', {
          Nama_Aset: fd.get('Nama_Aset'),
          Jenis: fd.get('Jenis'),
          Platform: fd.get('Platform'),
          Tipe_Cashflow: fd.get('Tipe_Cashflow'),
          Unit: Number(fd.get('Unit') || 0),
          Harga_Beli_Rata: Number(fd.get('Harga_Beli_Rata') || 0),
          Harga_Sekarang: Number(fd.get('Harga_Sekarang') || 0),
          Est_Yield_Bln_Net: Number(fd.get('Est_Yield_Bln_Net') || 0),
          Tgl_Update: FF.todayWita()
        });
        if (res && res.status === 'ok') {
          notify('Aset investasi berhasil disimpan.', 'success');
          if (typeof FF.refreshReportCache === 'function') FF.refreshReportCache();
          renderInvestmentsV2();
        } else {
          notify((res && res.message) || 'Gagal menyimpan aset.', 'error');
          return false;
        }
      }
    );
  }

  function openLiabilityModal(existing) {
    const e = existing || {};
    openSimpleModal(
      existing ? 'Edit Liabilitas' : 'Tambah Utang / Cicilan',
      '<div class="lf-form-grid">' +
        '<label>Nama Liabilitas <input name="Nama" required value="' + esc(e.Nama || '') + '" placeholder="mis. Cicilan Motor"></label>' +
        '<label>Kategori <select name="Kategori">' +
          ['KPR', 'Kredit_Kendaraan', 'Pinjaman_Bank', 'Utang_Pribadi', 'Lainnya'].map(function (k) {
            return '<option value="' + k + '"' + (e.Kategori === k ? ' selected' : '') + '>' + k.replace(/_/g, ' ') + '</option>';
          }).join('') +
        '</select></label>' +
        '<label>Pokok Awal (Rp) <input name="Pokok_Awal" type="number" min="0" required value="' + esc(e.Pokok_Awal || 0) + '"></label>' +
        '<label>Sisa Pokok (Rp) <input name="Sisa_Pokok" type="number" min="0" required value="' + esc(e.Sisa_Pokok || 0) + '"></label>' +
        '<label>Cicilan / Bulan (Rp) <input name="Cicilan_Bulanan" type="number" min="0" required value="' + esc(e.Cicilan_Bulanan || 0) + '"></label>' +
        '<label>Bunga (%/tahun) <input name="Bunga_Pct_Thn" type="number" step="0.1" min="0" value="' + esc(e.Bunga_Pct_Thn || 0) + '"></label>' +
        '<label>Sisa Tenor (bln) <input name="Tenor_Sisa_Bln" type="number" min="0" value="' + esc(e.Tenor_Sisa_Bln || 0) + '"></label>' +
        '<label>Tgl Jatuh Tempo <input name="Tgl_Jatuh_Tempo" value="' + esc(e.Tgl_Jatuh_Tempo || '15') + '" placeholder="mis. 15"></label>' +
      '</div>' +
      '<div class="lf-modal-foot"><button type="button" class="lf-btn-ghost" data-lf-close>Batal</button><button type="submit" class="lf-btn-emerald">Simpan Liabilitas</button></div>',
      async function (fd) {
        const res = await FF.apiPost('SAVE_LIABILITY', {
          ID_Liabilitas: e.ID_Liabilitas || '',
          Nama: fd.get('Nama'),
          Kategori: fd.get('Kategori'),
          Pokok_Awal: Number(fd.get('Pokok_Awal') || 0),
          Sisa_Pokok: Number(fd.get('Sisa_Pokok') || 0),
          Cicilan_Bulanan: Number(fd.get('Cicilan_Bulanan') || 0),
          Bunga_Pct_Thn: Number(fd.get('Bunga_Pct_Thn') || 0),
          Tenor_Sisa_Bln: Number(fd.get('Tenor_Sisa_Bln') || 0),
          Tgl_Jatuh_Tempo: fd.get('Tgl_Jatuh_Tempo')
        });
        if (res && res.status === 'ok') {
          notify('Data liabilitas disimpan.', 'success');
          renderInvestmentsV2();
        } else {
          notify((res && res.message) || 'Gagal menyimpan liabilitas.', 'error');
          return false;
        }
      }
    );
  }

  function openPrefilledTxForm(nama, nominal) {
    if (typeof FF.openTxModal === 'function') {
      FF.openTxModal({ Tipe: 'Expense', Nominal: nominal, Catatan: 'Bayar ' + nama });
    } else {
      const fab = document.getElementById('fabAddTx');
      if (fab) fab.click();
      setTimeout(function () {
        const nomInput = document.querySelector('input[name="Nominal"], #txNominal');
        const noteInput = document.querySelector('input[name="Catatan"], #txCatatan');
        if (nomInput) nomInput.value = String(nominal || '');
        if (noteInput) noteInput.value = 'Bayar ' + nama;
      }, 150);
    }
  }

  function bindEvents(container, summary, activeAssets, activeLiabs) {
    container.querySelectorAll('[data-lf-range]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.range = btn.getAttribute('data-lf-range');
        renderInvestmentsV2(container);
      });
    });
    container.querySelectorAll('[data-lf-comp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.compMode = btn.getAttribute('data-lf-comp');
        renderInvestmentsV2(container);
      });
    });
    container.querySelectorAll('[data-lf-ffbasis]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.ffBasis = btn.getAttribute('data-lf-ffbasis');
        renderInvestmentsV2(container);
      });
    });
    container.querySelectorAll('[data-lf-mobtab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.mobileTab = btn.getAttribute('data-lf-mobtab');
        renderInvestmentsV2(container);
      });
    });
    container.querySelectorAll('[data-lf-info]').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const k = btn.getAttribute('data-lf-info');
        ui.openInfoKey = ui.openInfoKey === k ? null : k;
        renderInvestmentsV2(container);
      });
    });
    container.querySelectorAll('[data-lf-action]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const act = btn.getAttribute('data-lf-action');
        const id = btn.getAttribute('data-id');

        if (act === 'toggle-privacy') {
          FF.state.hideBalances = !FF.state.hideBalances;
          FF.storageSet(FF.STORAGE_KEYS.HIDE_BALANCES, FF.state.hideBalances ? '1' : '0');
          renderInvestmentsV2(container);
        } else if (act === 'refresh') {
          if (FF.state.mode === 'live' && typeof FF.loadInit === 'function') {
            await FF.loadInit();
          }
          notify('Harga & data neraca diperbarui.', 'success');
          renderInvestmentsV2(container);
        } else if (act === 'save-snapshot') {
          const res = await FF.apiPost('SAVE_SNAPSHOT', { Periode: summary.Periode });
          if (res && res.status === 'ok') {
            if (FF.state.mode === 'live' && typeof FF.loadInit === 'function') await FF.loadInit();
            notify(res.message || 'Snapshot neraca tersimpan.', 'success');
            renderInvestmentsV2(container);
          } else {
            notify((res && res.message) || 'Gagal menyimpan snapshot.', 'error');
          }
        } else if (act === 'save-targets') {
          const k = Number((container.querySelector('#lfTargetKas') || {}).value || 20);
          const y = Number((container.querySelector('#lfTargetYield') || {}).value || 70);
          const e = Number((container.querySelector('#lfTargetEmas') || {}).value || 10);
          const res = await FF.apiPost('UPDATE_SETTINGS', {
            TARGET_ALOKASI_KAS_PCT: String(k),
            TARGET_ALOKASI_YIELD_PCT: String(y),
            TARGET_ALOKASI_EMAS_PCT: String(e)
          });
          notify(res && res.status === 'ok' ? 'Target alokasi disimpan ke Pengaturan_App.' : 'Gagal menyimpan target.', res && res.status === 'ok' ? 'success' : 'error');
          renderInvestmentsV2(container);
        } else if (act === 'save-yield') {
          const v = Number((container.querySelector('#lfYieldInput') || {}).value || 6);
          const res = await FF.apiPost('UPDATE_SETTINGS', { ASUMSI_YIELD_BERSIH_PCT: String(v) });
          notify(res && res.status === 'ok' ? 'Asumsi yield bersih diperbarui.' : 'Gagal memperbarui yield.', res && res.status === 'ok' ? 'success' : 'error');
          renderInvestmentsV2(container);
        } else if (act === 'add-asset') {
          openAddAssetModal();
        } else if (act === 'edit-inline-asset') {
          ui.editingAssetId = id;
          renderInvestmentsV2(container);
        } else if (act === 'cancel-inline-asset') {
          ui.editingAssetId = null;
          renderInvestmentsV2(container);
        } else if (act === 'save-inline-asset') {
          const unit = Number((container.querySelector('#lfEditUnit') || {}).value || 0);
          const price = Number((container.querySelector('#lfEditPrice') || {}).value || 0);
          const yld = Number((container.querySelector('#lfEditYield') || {}).value || 0);
          const res = await FF.apiPost('QUICK_UPDATE_ASSET_PRICE', {
            ID_Aset: id,
            Unit: unit,
            Harga_Sekarang: price,
            Est_Yield_Bln_Net: yld,
            Tgl_Update: FF.todayWita()
          });
          ui.editingAssetId = null;
          notify(res && res.status === 'ok' ? 'Harga & yield aset diperbarui.' : 'Gagal memperbarui aset.', res && res.status === 'ok' ? 'success' : 'error');
          renderInvestmentsV2(container);
        } else if (act === 'delete-asset') {
          if (global.confirm('Hapus aset ini dari portofolio aktif?')) {
            const res = await FF.apiPost('DELETE_ASSET', { ID_Aset: id });
            notify(res && res.status === 'ok' ? 'Aset dihapus.' : 'Gagal menghapus aset.', res && res.status === 'ok' ? 'success' : 'error');
            renderInvestmentsV2(container);
          }
        } else if (act === 'add-liab') {
          openLiabilityModal(null);
        } else if (act === 'edit-liab') {
          const found = activeLiabs.find(function (l) { return l.ID_Liabilitas === id; });
          if (found) openLiabilityModal(found);
        } else if (act === 'delete-liab') {
          if (global.confirm('Hapus liabilitas ini?')) {
            const res = await FF.apiPost('DELETE_LIABILITY', { ID_Liabilitas: id });
            notify(res && res.status === 'ok' ? 'Liabilitas dihapus.' : 'Gagal menghapus liabilitas.', res && res.status === 'ok' ? 'success' : 'error');
            renderInvestmentsV2(container);
          }
        } else if (act === 'pay-cc' || act === 'pay-liab') {
          openPrefilledTxForm(btn.getAttribute('data-nama') || 'Tagihan', btn.getAttribute('data-nom') || 0);
        } else if (act === 'open-strategy') {
          openStrategyModal(activeLiabs);
        }
      });
    });
  }

  FF.renderInvestments = renderInvestmentsV2;
  FF.renderInvestmentsV2 = renderInvestmentsV2;
})(window);
