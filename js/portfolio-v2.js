/**
 * js/portfolio-v2.js — Launa Finance Pro V2.0
 * Modul Portofolio, Neraca, Arus Kas (Kiyosaki), Rasio Kebebasan Finansial & Daftar Liabilitas.
 * Menggantikan tampilan lama FF.renderInvestments() tanpa memutus kontrak lintas modul.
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

  function fmtRpShort(val) {
    if (isHidden()) return '••••';
    const n = Number(val) || 0;
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    if (abs >= 1e9) return sign + 'Rp ' + (abs / 1e9).toFixed(2).replace('.', ',') + ' M';
    if (abs >= 1e6) return sign + 'Rp ' + (abs / 1e6).toFixed(abs % 1e6 === 0 ? 0 : 1).replace('.', ',') + ' jt';
    if (abs >= 1e3) return sign + 'Rp ' + Math.round(abs / 1e3) + ' rb';
    return sign + 'Rp ' + Math.round(abs);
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
    pctx.strokeStyle = stripeHex || 'rgba(255,255,255,0.42)';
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

    // Jika belum ada snapshot di live mode, bangun 1 titik posisi saat ini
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

  function formatPeriodeLabel(ym) {
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
    const p = String(ym || '').split('-');
    if (p.length !== 2) return String(ym || '');
    return (names[Number(p[1]) - 1] || p[1]) + " '" + p[0].slice(2);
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

  function renderHeroAndCompCharts(summary, snaps) {
    if (!global.Chart) return;
    destroyCharts();

    const dark = isDark();
    const textCol = dark ? '#CBD5E1' : '#334155';
    const gridCol = dark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
    const netCol = dark ? PALETTE.netDark : PALETTE.netLight;
    const netPtCol = dark ? PALETTE.netDarkPt : PALETTE.netLightPt;
    const isMobile = global.innerWidth < 640;

    // 1. HERO CHART: TREN NERACA
    const trendCanvas = document.getElementById('lfTrendChart');
    if (trendCanvas) {
      const ctx = trendCanvas.getContext('2d');
      const ccPattern = createDiagonalHatchPattern(ctx, PALETTE.cc, dark ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.55)');
      const labels = snaps.map(function (s) { return formatPeriodeLabel(s.Periode); });

      chartTrend = new global.Chart(ctx, {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            { label: 'Kas Cair', data: snaps.map(function (s) { return FF.safeNum(s.Kas_Cair, 0); }), backgroundColor: PALETTE.kas, stack: 'neraca', borderRadius: 3 },
            { label: 'Aset Arus Kas (Yield)', data: snaps.map(function (s) { return FF.safeNum(s.Invest_Yield, 0); }), backgroundColor: PALETTE.yield, stack: 'neraca', borderRadius: 3 },
            { label: 'Emas / Lindung Nilai', data: snaps.map(function (s) { return FF.safeNum(s.Invest_NonYield, 0); }), backgroundColor: PALETTE.emas, stack: 'neraca', borderRadius: 3 },
            { label: 'CC / PayLater', data: snaps.map(function (s) { return -Math.abs(FF.safeNum(s.Liab_CC, 0)); }), backgroundColor: ccPattern, borderColor: PALETTE.cc, borderWidth: 1, stack: 'neraca' },
            { label: 'Cicilan / Utang', data: snaps.map(function (s) { return -Math.abs(FF.safeNum(s.Liab_Cicilan, 0)); }), backgroundColor: PALETTE.cicilan, stack: 'neraca', borderRadius: 3 },
            {
              type: 'line',
              label: 'Net Worth',
              data: snaps.map(function (s) { return FF.safeNum(s.Net_Worth, 0); }),
              borderColor: netCol,
              backgroundColor: netPtCol,
              pointBackgroundColor: netPtCol,
              pointBorderColor: dark ? '#0B1120' : '#FFFFFF',
              pointBorderWidth: 2,
              pointRadius: isMobile ? 4 : 5,
              borderWidth: 2.5,
              tension: 0.25,
              order: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: textCol, boxWidth: 12, font: { size: isMobile ? 10 : 11 }, usePointStyle: true }
            },
            tooltip: {
              callbacks: {
                label: function (item) {
                  return item.dataset.label + ': ' + fmtRp(item.parsed.y);
                }
              }
            }
          },
          scales: {
            x: { stacked: true, grid: { display: false }, ticks: { color: textCol, font: { size: isMobile ? 10 : 11 } } },
            y: {
              stacked: true,
              grid: { color: gridCol },
              ticks: {
                color: textCol,
                font: { size: isMobile ? 10 : 11 },
                callback: function (v) { return isHidden() ? '•••' : fmtRpShort(v); }
              }
            }
          }
        }
      });
    }

    // 2. KOMPOSISI ASET VS LIABILITAS (HORIZONTAL STACKED BAR)
    const compCanvas = document.getElementById('lfCompChart');
    if (compCanvas) {
      const ctx = compCanvas.getContext('2d');
      const ccPattern = createDiagonalHatchPattern(ctx, PALETTE.cc, dark ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.55)');
      const totA = summary.Total_Aset || 0;
      const tKas = getPrefNum('TARGET_ALOKASI_KAS_PCT', 20);
      const tYld = getPrefNum('TARGET_ALOKASI_YIELD_PCT', 70);
      const tEms = getPrefNum('TARGET_ALOKASI_EMAS_PCT', 10);

      const isTarget = ui.compMode === 'target';
      const labels = isTarget ? ['Aset Saat Ini (%)', 'Target Aset (%)'] : ['Aset', 'Liabilitas'];
      const kasCur = totA > 0 ? (summary.Kas_Cair / totA) * 100 : 0;
      const yldCur = totA > 0 ? (summary.Invest_Yield / totA) * 100 : 0;
      const emsCur = totA > 0 ? (summary.Invest_NonYield / totA) * 100 : 0;

      const datasets = isTarget
        ? [
            { label: 'Kas Cair', data: [kasCur, tKas], backgroundColor: PALETTE.kas, stack: 's' },
            { label: 'Aset Arus Kas (Yield)', data: [yldCur, tYld], backgroundColor: PALETTE.yield, stack: 's' },
            { label: 'Emas / Lindung Nilai', data: [emsCur, tEms], backgroundColor: PALETTE.emas, stack: 's' }
          ]
        : [
            { label: 'Kas Cair', data: [summary.Kas_Cair, 0], backgroundColor: PALETTE.kas, stack: 's' },
            { label: 'Aset Arus Kas (Yield)', data: [summary.Invest_Yield, 0], backgroundColor: PALETTE.yield, stack: 's' },
            { label: 'Emas / Lindung Nilai', data: [summary.Invest_NonYield, 0], backgroundColor: PALETTE.emas, stack: 's' },
            { label: 'CC / PayLater', data: [0, summary.Liab_CC], backgroundColor: ccPattern, borderColor: PALETTE.cc, borderWidth: 1, stack: 's' },
            { label: 'Cicilan / Utang', data: [0, summary.Liab_Cicilan], backgroundColor: PALETTE.cicilan, stack: 's' }
          ];

      chartComp = new global.Chart(ctx, {
        type: 'bar',
        data: { labels: labels, datasets: datasets },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: textCol, boxWidth: 11, font: { size: 10 }, usePointStyle: true } },
            tooltip: {
              callbacks: {
                label: function (item) {
                  return isTarget
                    ? item.dataset.label + ': ' + fmtPct(item.parsed.x, 1)
                    : item.dataset.label + ': ' + fmtRp(item.parsed.x);
                }
              }
            }
          },
          scales: {
            x: {
              stacked: true,
              max: isTarget ? 100 : undefined,
              grid: { color: gridCol },
              ticks: {
                color: textCol,
                font: { size: 10 },
                callback: function (v) { return isTarget ? v + '%' : (isHidden() ? '•••' : fmtRpShort(v)); }
              }
            },
            y: { stacked: true, grid: { display: false }, ticks: { color: textCol, font: { size: 11, weight: '600' } } }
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
    const dsrCls = summary.DSR_Pct === null ? 'is-neutral'
      : (summary.DSR_Pct <= 30 ? 'is-good' : (summary.DSR_Pct <= 40 ? 'is-warn' : 'is-bad'));
    const dtaCls = summary.DTA_Pct === null ? 'is-neutral'
      : (summary.DTA_Pct < 30 ? 'is-good' : (summary.DTA_Pct <= 50 ? 'is-warn' : 'is-bad'));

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

    // Daftar Aset Aktif
    const activeAssets = (FF.state.portofolio_investasi || []).filter(FF.isAssetActive);
    const latestUpdate = activeAssets.reduce(function (mx, a) {
      const d = String(a.Tgl_Update || '');
      return d > mx ? d : mx;
    }, '') || (isDemo ? '2026-12-28' : '—');

    // Daftar Liabilitas Aktif + CC Otomatis
    const ccRow = getCcAccountRow(summary);
    const activeLiabs = (FF.state.liabilitas || []).filter(function (l) {
      return l && String(l.Status || '').toUpperCase() === 'ACTIVE';
    });
    const liabCount = (ccRow && ccRow.used > 0 ? 1 : 0) + activeLiabs.length;

    // Target alokasi
    const tKas = getPrefNum('TARGET_ALOKASI_KAS_PCT', 20);
    const tYld = getPrefNum('TARGET_ALOKASI_YIELD_PCT', 70);
    const tEms = getPrefNum('TARGET_ALOKASI_EMAS_PCT', 10);

    const rangeLabel = ui.range === '6B' ? '6 Bulan' : (ui.range === '1T' ? '1 Tahun' : 'Semua');
    const reconOk = summary.Recon_Diff === 0;

    // Bangun baris tabel aset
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
          const isEdit = ui.editingAssetId === a.ID_Aset;
          const cfColor = cf === 'Non-Yield' ? 'is-amber' : 'is-green';

          if (isEdit) {
            return '<tr class="lf-inline-edit-row">' +
              '<td><strong>' + esc(a.Nama_Aset) + '</strong><div class="lf-sub">' + esc(cf) + ' • ' + esc(a.Platform || '-') + '</div></td>' +
              '<td><input type="number" step="any" min="0" id="lfEditUnit" class="lf-mini-input" value="' + esc(unit) + '"></td>' +
              '<td>' + esc(fmtRp(hBeli)) + '</td>' +
              '<td><input type="number" step="any" min="0" id="lfEditPrice" class="lf-mini-input" value="' + esc(hSk) + '"></td>' +
              '<td>' + esc(fmtRp(nilai)) + '</td>' +
              '<td><input type="number" step="any" min="0" id="lfEditYield" class="lf-mini-input" value="' + esc(yld) + '"></td>' +
              '<td class="lf-actions">' +
                '<button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-lf-action="save-inline-asset" data-id="' + esc(a.ID_Aset) + '">✓</button>' +
                '<button type="button" class="ff-btn ff-btn-ghost ff-btn-sm" data-lf-action="cancel-inline-asset">✕</button>' +
              '</td>' +
            '</tr>';
          }

          return '<tr>' +
            '<td>' +
              '<div class="lf-asset-name">' + esc(a.Nama_Aset) + (stale ? ' <span class="lf-badge-stale">Harga &gt;30 hr</span>' : '') + '</div>' +
              '<div class="lf-sub"><span class="lf-tag ' + cfColor + '">' + esc(cf) + '</span> ' + esc(a.Platform || a.Kelas_Aset || a.Jenis) + '</div>' +
            '</td>' +
            '<td class="num">' + esc(unit.toLocaleString('id-ID')) + '</td>' +
            '<td class="num">' + esc(fmtRp(hBeli)) + '</td>' +
            '<td class="num">' + esc(fmtRp(hSk)) + '</td>' +
            '<td class="num"><strong>' + esc(fmtRp(nilai)) + '</strong><div class="lf-sub ' + (pl >= 0 ? 'ff-amt-income' : 'ff-amt-expense') + '">' + (pl >= 0 ? '+' : '') + esc(fmtRpShort(pl)) + ' (' + (pl >= 0 ? '+' : '') + fmtPct(plPct, 1) + ')</div></td>' +
            '<td class="num">' + esc(fmtRp(yld)) + '</td>' +
            '<td class="lf-actions">' +
              '<button type="button" class="lf-icon-btn" data-lf-action="edit-inline-asset" data-id="' + esc(a.ID_Aset) + '" title="Update cepat harga/unit/yield">✎</button>' +
              '<button type="button" class="lf-icon-btn is-danger" data-lf-action="delete-asset" data-id="' + esc(a.ID_Aset) + '" title="Hapus aset">✕</button>' +
            '</td>' +
          '</tr>';
        }).join('');

    // Kartu aset untuk mobile (<768px)
    const assetCardsHtml = activeAssets.length === 0
      ? '<div class="ff-empty-state"><p>Belum ada aset investasi tercatat.</p></div>'
      : activeAssets.map(function (a) {
          const unit = FF.safeNum(a.Unit, 0);
          const nilai = unit > 0 ? unit * FF.safeNum(a.Harga_Sekarang, 0) : FF.safeNum(a.Nilai_Saat_Ini, 0);
          const modal = unit > 0 ? unit * FF.safeNum(a.Harga_Beli_Rata, 0) : FF.safeNum(a.Modal_Beli, 0);
          const pl = Math.round(nilai - modal);
          const stale = daysSince(a.Tgl_Update) > 30;
          const cf = String(a.Tipe_Cashflow || FF.inferAssetCashflow(a.Jenis, a.Kelas_Aset));
          return '<div class="lf-mobile-card">' +
            '<div class="lf-mc-head"><div><strong>' + esc(a.Nama_Aset) + '</strong>' + (stale ? ' <span class="lf-badge-stale">Harga &gt;30 hr</span>' : '') + '<div class="lf-sub">' + esc(cf) + ' • ' + esc(a.Platform || '-') + '</div></div><strong>' + esc(fmtRp(nilai)) + '</strong></div>' +
            '<div class="lf-mc-meta"><span>Unit: ' + esc(unit.toLocaleString('id-ID')) + '</span><span class="' + (pl >= 0 ? 'ff-amt-income' : 'ff-amt-expense') + '">P/L: ' + (pl >= 0 ? '+' : '') + esc(fmtRpShort(pl)) + '</span><span>Yield: ' + esc(fmtRpShort(a.Est_Yield_Bln_Net || 0)) + '/bln</span></div>' +
            '<div class="lf-mc-actions"><button type="button" class="ff-btn ff-btn-outline ff-btn-sm" data-lf-action="edit-inline-asset" data-id="' + esc(a.ID_Aset) + '">✎ Update</button><button type="button" class="ff-btn ff-btn-ghost ff-btn-sm" data-lf-action="delete-asset" data-id="' + esc(a.ID_Aset) + '">✕ Hapus</button></div>' +
          '</div>';
        }).join('');

    // Baris liabilitas
    let liabRowsHtml = '';
    if (ccRow && ccRow.used > 0) {
      liabRowsHtml += '<tr class="lf-liab-cc">' +
        '<td><div class="lf-asset-name"><span class="lf-swatch lf-swatch-cc"></span>' + esc(ccRow.nama) + '</div><div class="lf-sub">Otomatis dari Daftar Akun • Jatuh tempo tgl ' + esc(ccRow.dueDay) + '</div></td>' +
        '<td><div class="lf-sub">Limit terpakai</div><strong>' + esc(fmtRp(ccRow.used)) + '</strong></td>' +
        '<td class="lf-actions"><button type="button" class="ff-btn ff-btn-outline ff-btn-sm" data-lf-action="pay-cc" data-nama="' + esc(ccRow.nama) + '" data-nom="' + esc(ccRow.used) + '">Bayar</button></td>' +
      '</tr>';
    }
    liabRowsHtml += activeLiabs.map(function (l) {
      const pokok = Math.max(0, FF.safeNum(l.Pokok_Awal, 0));
      const sisa = Math.max(0, FF.safeNum(l.Sisa_Pokok, 0));
      const lunasPct = pokok > 0 ? Math.min(100, Math.max(0, Math.round(((pokok - sisa) / pokok) * 100))) : 0;
      return '<tr>' +
        '<td>' +
          '<div class="lf-asset-name"><span class="lf-swatch" style="background:' + PALETTE.cicilan + '"></span>' + esc(l.Nama) + '</div>' +
          '<div class="lf-sub">' + esc(String(l.Kategori || '').replace(/_/g, ' ')) + ' • Jatuh tempo tgl ' + esc(l.Tgl_Jatuh_Tempo || '15') + '</div>' +
          '<div class="lf-liab-prog-wrap"><div class="lf-liab-prog"><span style="width:' + lunasPct + '%"></span></div><span class="lf-sub">' + lunasPct + '% lunas dari ' + esc(fmtRpShort(pokok)) + '</span></div>' +
        '</td>' +
        '<td><strong>' + esc(fmtRp(sisa)) + '</strong><div class="lf-sub">' + esc(fmtRpShort(l.Cicilan_Bulanan)) + '/bln • ' + esc(l.Bunga_Pct_Thn || 0) + '%/thn • ~' + esc(l.Tenor_Sisa_Bln || 0) + ' bln</div></td>' +
        '<td class="lf-actions">' +
          '<button type="button" class="ff-btn ff-btn-outline ff-btn-sm" data-lf-action="pay-liab" data-id="' + esc(l.ID_Liabilitas) + '" data-nama="' + esc(l.Nama) + '" data-nom="' + esc(l.Cicilan_Bulanan) + '">Bayar</button>' +
          '<button type="button" class="lf-icon-btn" data-lf-action="edit-liab" data-id="' + esc(l.ID_Liabilitas) + '" title="Edit liabilitas">✎</button>' +
          '<button type="button" class="lf-icon-btn is-danger" data-lf-action="delete-liab" data-id="' + esc(l.ID_Liabilitas) + '" title="Hapus liabilitas">✕</button>' +
        '</td>' +
      '</tr>';
    }).join('');
    if (!liabRowsHtml) {
      liabRowsHtml = '<tr><td colspan="3"><div class="ff-empty-state"><p>Tidak ada kartu kredit terpakai maupun utang cicilan aktif. Neraca bebas utang! 🎉</p></div></td></tr>';
    }

    const totalPlCls = summary.Total_Gain_Loss >= 0 ? 'ff-amt-income' : 'ff-amt-expense';

    container.innerHTML =
      '<div class="lf-v2">' +
        // HEADER
        '<div class="lf-header">' +
          '<div class="lf-header-left">' +
            '<h1 class="ff-view-title">Portofolio &amp; Investasi</h1>' +
            '<span class="lf-mode-pill ' + (isDemo ? 'is-demo' : 'is-live') + '">● ' + (isDemo ? 'DEMO MODE' : 'LIVE MODE') + '</span>' +
          '</div>' +
          '<div class="lf-header-actions">' +
            '<button type="button" class="ff-btn ff-btn-outline ff-btn-sm" data-lf-action="toggle-privacy">' + (isHidden() ? '◉ Tampilkan' : '◉ Sembunyikan') + '</button>' +
            '<button type="button" class="ff-btn ff-btn-outline ff-btn-sm" data-lf-action="refresh">↻ Refresh Harga</button>' +
            '<button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-lf-action="save-snapshot">▣ Simpan Snapshot</button>' +
          '</div>' +
        '</div>' +

        // BARIS 1: 4 KARTU KPI
        '<div class="lf-kpi-grid">' +
          '<article class="lf-kpi-card">' +
            '<div class="lf-kpi-head"><span>TOTAL ASET</span>' + infoIconHtml('aset', 'Kas Cair (selain Kartu Kredit) + Nilai Investasi Aktif.') + '</div>' +
            '<div class="lf-kpi-val">' + esc(fmtRp(summary.Total_Aset)) + '</div>' +
            '<div class="lf-kpi-sub">Kas Cair + Investasi</div>' +
            '<span class="lf-kpi-badge ' + runwayCls + '">Runway Dana Darurat: ' + (summary.Runway_Bln === null ? '—' : summary.Runway_Bln.toFixed(2).replace('.', ',') + ' bln') + '</span>' +
          '</article>' +
          '<article class="lf-kpi-card">' +
            '<div class="lf-kpi-head"><span>TOTAL LIABILITAS</span>' + infoIconHtml('liab', 'Saldo negatif Kartu Kredit + Sisa Pokok Daftar Liabilitas. Tagihan rutin Pending tidak dihitung ganda.') + '</div>' +
            '<div class="lf-kpi-val">' + esc(fmtRp(summary.Total_Liabilitas)) + '</div>' +
            '<div class="lf-kpi-sub">CC + Cicilan Aktif</div>' +
            '<span class="lf-kpi-badge ' + dsrCls + '">DSR: ' + fmtPct(summary.DSR_Pct, 1) + '</span>' +
          '</article>' +
          '<article class="lf-kpi-card">' +
            '<div class="lf-kpi-head"><span>NET WORTH (KEKAYAAN BERSIH)</span>' + infoIconHtml('nw', 'Total Aset dikurangi Total Liabilitas.') + '</div>' +
            '<div class="lf-kpi-val ' + (summary.Net_Worth < 0 ? 'ff-amt-expense' : '') + '">' + esc(fmtRp(summary.Net_Worth)) + '</div>' +
            '<div class="lf-kpi-sub">Total Aset − Total Liabilitas</div>' +
            '<span class="lf-kpi-badge ' + (summary.Surplus >= 0 ? 'is-good' : 'is-bad') + '">Savings Rate: ' + fmtPct(summary.Savings_Rate_Pct, 1) + ' • ' + (summary.Surplus >= 0 ? '+' : '') + esc(fmtRpShort(summary.Surplus)) + '/bln</span>' +
          '</article>' +
          '<article class="lf-kpi-card">' +
            '<div class="lf-kpi-head"><span>DEBT-TO-ASSET RATIO</span>' + infoIconHtml('dta', 'Total Liabilitas ÷ Total Aset × 100%. Hijau <30%, Kuning 30–50%, Merah >50%.') + '</div>' +
            '<div class="lf-kpi-val ' + (dtaCls === 'is-good' ? 'ff-amt-income' : (dtaCls === 'is-bad' ? 'ff-amt-expense' : '')) + '">' + (summary.DTA_Pct === null ? '—' : fmtPct(summary.DTA_Pct, 1)) + '</div>' +
            '<div class="lf-dta-legend"><span class="is-good">&lt;30% Hijau</span><span class="is-warn">30–50% Kuning</span><span class="is-bad">&gt;50% Merah</span></div>' +
          '</article>' +
        '</div>' +

        // BARIS 2: HERO CHART TREN NERACA
        '<section class="ff-card lf-hero-card">' +
          '<div class="lf-card-head">' +
            '<div class="lf-card-title-wrap"><h3>Tren Neraca (' + rangeLabel + ')</h3>' + infoIconHtml('trend', 'Batang atas: aset (biru kas, hijau yield, amber emas). Batang bawah: liabilitas (magenta arsir CC, merah tua cicilan). Garis: Net Worth.') + '</div>' +
            '<div class="lf-pill-group">' +
              '<button type="button" class="lf-pill ' + (ui.range === '6B' ? 'is-active' : '') + '" data-lf-range="6B"><span class="lf-desk">6 Bln</span><span class="lf-mob">6B</span></button>' +
              '<button type="button" class="lf-pill ' + (ui.range === '1T' ? 'is-active' : '') + '" data-lf-range="1T"><span class="lf-desk">1 Thn</span><span class="lf-mob">1T</span></button>' +
              '<button type="button" class="lf-pill ' + (ui.range === 'ALL' ? 'is-active' : '') + '" data-lf-range="ALL"><span class="lf-desk">Semua</span><span class="lf-mob">All</span></button>' +
            '</div>' +
          '</div>' +
          '<div class="lf-chart-box lf-chart-hero"><canvas id="lfTrendChart"></canvas></div>' +
          (totalSnapsAll <= 1 ? '<p class="lf-chart-note">Garis tren terbentuk otomatis mulai bulan ke-2 setelah snapshot bulanan tersimpan.</p>' : '') +
          '<div class="lf-mob-snap-wrap"><button type="button" class="ff-btn ff-btn-primary ff-btn-sm ff-w-full" data-lf-action="save-snapshot">▣ Simpan Snapshot Bulan Ini</button></div>' +
        '</section>' +

        // BARIS 3: KOMPOSISI + PETA ALUR KAS
        '<div class="lf-grid-2">' +
          '<section class="ff-card">' +
            '<div class="lf-card-head">' +
              '<div class="lf-card-title-wrap"><h3>Komposisi Aset vs Liabilitas</h3>' + infoIconHtml('comp', 'Perbandingan struktur aset terhadap liabilitas atau target alokasi rebalancing pribadi.') + '</div>' +
              '<div class="lf-pill-group">' +
                '<button type="button" class="lf-pill ' + (ui.compMode === 'current' ? 'is-active' : '') + '" data-lf-comp="current">Saat Ini</button>' +
                '<button type="button" class="lf-pill ' + (ui.compMode === 'target' ? 'is-active' : '') + '" data-lf-comp="target">vs Target</button>' +
              '</div>' +
            '</div>' +
            '<div class="lf-chart-box lf-chart-comp"><canvas id="lfCompChart"></canvas></div>' +
            (ui.compMode === 'target'
              ? '<div class="lf-target-edit">' +
                  '<label>Kas % <input type="number" min="0" max="100" id="lfTargetKas" value="' + tKas + '"></label>' +
                  '<label>Yield % <input type="number" min="0" max="100" id="lfTargetYield" value="' + tYld + '"></label>' +
                  '<label>Emas % <input type="number" min="0" max="100" id="lfTargetEmas" value="' + tEms + '"></label>' +
                  '<button type="button" class="ff-btn ff-btn-outline ff-btn-sm" data-lf-action="save-targets">Simpan Target</button>' +
                '</div>'
              : '') +
          '</section>' +

          '<section class="ff-card">' +
            '<div class="lf-card-head">' +
              '<div class="lf-card-title-wrap"><h3>Peta Alur Kas (Prinsip Kiyosaki)</h3>' + infoIconHtml('kiyosaki', 'Aset menghasilkan arus kas pasif, liabilitas memicu arus keluar. Surplus dipisahkan agar rekonsiliasi selalu klop 0 selisih.') + '</div>' +
              '<span class="lf-recon-badge ' + (reconOk ? 'is-ok' : 'is-bad') + '">' + (reconOk ? '✓ Terekonsiliasi' : '⚠ Selisih ' + fmtRpShort(summary.Recon_Diff)) + '</span>' +
            '</div>' +
            '<div class="lf-kiyosaki">' +
              '<div class="lf-k-node is-asset"><span>1. ASET</span><strong>' + esc(fmtRp(summary.Total_Aset)) + '</strong><small>Yield: +' + esc(fmtRpShort(summary.Income_Pasif)) + '/bln</small></div>' +
              '<div class="lf-k-arrow">→ <span>Yield +' + esc(fmtRpShort(summary.Income_Pasif)) + '/bln</span></div>' +
              '<div class="lf-k-node is-income"><span>2. PEMASUKAN</span><strong>' + esc(fmtRp(summary.Total_Income)) + '</strong><small>Aktif ' + esc(fmtRpShort(summary.Income_Aktif)) + ' + Pasif ' + esc(fmtRpShort(summary.Income_Pasif)) + '</small></div>' +
              '<div class="lf-k-arrow">↓ <span>Belanja</span></div>' +
              '<div class="lf-k-node is-expense"><span>3. PENGELUARAN</span><strong>' + esc(fmtRp(summary.Expense_Total)) + '</strong><small>Rutin ' + esc(fmtRpShort(summary.Expense_Rutin_Hidup)) + (summary.Total_Cicilan_Bulanan > 0 ? ' + Cicilan ' + esc(fmtRpShort(summary.Total_Cicilan_Bulanan)) : '') + '</small></div>' +
              '<div class="lf-k-node is-liab"><span>4. LIABILITAS</span><strong>' + esc(fmtRp(summary.Total_Liabilitas)) + '</strong><small>Arus Keluar −' + esc(fmtRpShort(summary.Total_Cicilan_Bulanan)) + '/bln</small></div>' +
              '<div class="lf-k-node is-surplus"><span>SURPLUS (SISA)</span><strong>' + (summary.Surplus >= 0 ? '+' : '') + esc(fmtRp(summary.Surplus)) + '</strong><small>Savings Rate: ' + fmtPct(summary.Savings_Rate_Pct, 1) + ' • ↺ Alokasi ke Aset</small></div>' +
            '</div>' +
          '</section>' +
        '</div>' +

        // BARIS 4: RASIO KEBEBASAN FINANSIAL (JUJUR SKALA + ZOOM)
        '<section class="ff-card">' +
          '<div class="lf-card-head">' +
            '<div class="lf-card-title-wrap"><h3>Rasio Kebebasan Finansial</h3>' + infoIconHtml('ff', 'Income Pasif per bulan dibagi basis pengeluaran bulanan. Bar utama selalu jujur skala 0–100%.') + '</div>' +
            '<div class="lf-ff-controls">' +
              '<label class="lf-yield-ctrl">Asumsi Yield <input type="number" step="0.5" min="1" max="30" id="lfYieldInput" value="' + yieldPctThn + '"> %/thn <button type="button" class="ff-btn ff-btn-ghost ff-btn-sm" data-lf-action="save-yield">Set</button></label>' +
              '<div class="lf-pill-group">' +
                '<button type="button" class="lf-pill ' + (ui.ffBasis === 'current' ? 'is-active' : '') + '" data-lf-ffbasis="current">Bln Ini</button>' +
                '<button type="button" class="lf-pill ' + (ui.ffBasis === 'avg3' ? 'is-active' : '') + '" data-lf-ffbasis="avg3">Rata² 3 Bln</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="lf-ff-stats">' +
            '<div><span>Pasif / bln</span><strong>' + esc(fmtRp(summary.Income_Pasif)) + '</strong></div>' +
            '<div><span>Target / bln (' + esc(basis.label) + ')</span><strong>' + esc(fmtRp(expBasis)) + '</strong></div>' +
            '<div><span>Gap</span><strong>+' + esc(fmtRp(ffGap)) + '/bln</strong></div>' +
            '<div><span>Est. Target Aset (@' + yieldPctThn + '% net)</span><strong>' + esc(fmtRpShort(targetAset)) + '</strong></div>' +
          '</div>' +
          '<div class="lf-ff-bar-block">' +
            '<div class="lf-ff-bar-label"><span>Skala Penuh 0–100%</span><strong>' + fmtPct(ffRatio, 2) + '</strong></div>' +
            '<div class="lf-ff-track">' +
              '<div class="lf-ff-fill" style="width:' + mainFillPct + '%"></div>' +
              '<div class="lf-ff-needle" style="left:' + mainFillPct + '%"></div>' +
            '</div>' +
            '<div class="lf-ff-marks"><span style="left:0%">0%</span><span style="left:5%">5% Tagihan</span><span style="left:25%">25% Pokok</span><span style="left:50%">50% Lean FIRE</span><span style="left:100%">100% Bebas</span></div>' +
          '</div>' +
          '<div class="lf-ff-bar-block is-zoom">' +
            '<div class="lf-ff-bar-label"><span>Zoom Skala Awal (0–' + zoomMax + '%)</span><strong>' + fmtPct(ffRatio, 2) + ' / ' + zoomMax + '%</strong></div>' +
            '<div class="lf-ff-track is-zoom"><div class="lf-ff-fill is-zoom" style="width:' + zoomFillPct + '%"></div></div>' +
          '</div>' +
        '</section>' +

        // BARIS 5: DUA PANEL DETAIL (PORTOFOLIO & LIABILITAS)
        '<div class="lf-mob-tab-bar">' +
          '<button type="button" class="lf-pill ' + (ui.mobileTab === 'assets' ? 'is-active' : '') + '" data-lf-mobtab="assets">Aset Investasi (' + activeAssets.length + ')</button>' +
          '<button type="button" class="lf-pill ' + (ui.mobileTab === 'liab' ? 'is-active' : '') + '" data-lf-mobtab="liab">Liabilitas (' + liabCount + ')</button>' +
        '</div>' +
        '<div class="lf-detail-grid">' +
          '<section class="ff-card lf-panel-assets ' + (ui.mobileTab === 'assets' ? 'is-mob-active' : '') + '">' +
            '<div class="lf-card-head">' +
              '<div><h3>Portofolio Aset Investasi</h3><div class="lf-sub">Update terakhir: ' + esc(latestUpdate) + ' • Modal: ' + esc(fmtRp(summary.Total_Modal)) + ' • P/L: <span class="' + totalPlCls + '">' + (summary.Total_Gain_Loss >= 0 ? '+' : '') + esc(fmtRpShort(summary.Total_Gain_Loss)) + ' (' + fmtPct(summary.Total_Gain_Loss_Pct, 1) + ')</span></div></div>' +
              '<button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-lf-action="add-asset">+ Tambah Aset</button>' +
            '</div>' +
            '<div class="lf-table-wrap lf-desk-only">' +
              '<table class="lf-table"><thead><tr><th>Aset / Tipe Cashflow &amp; Platform</th><th class="num">Unit</th><th class="num">Beli Avg</th><th class="num">Harga Skrg</th><th class="num">Nilai &amp; P/L</th><th class="num">Yield/Bln*</th><th>Aksi</th></tr></thead>' +
              '<tbody>' + assetRowsHtml + '</tbody>' +
              '<tfoot><tr><td colspan="4"><strong>TOTAL PORTOFOLIO</strong></td><td class="num"><strong>' + esc(fmtRp(summary.Total_Invest)) + '</strong></td><td class="num"><strong>' + esc(fmtRp(summary.Income_Pasif)) + '</strong></td><td></td></tr></tfoot></table>' +
            '</div>' +
            '<div class="lf-mob-cards">' + assetCardsHtml + '</div>' +
            '<p class="lf-footnote">*Estimasi bersih setelah pajak, disetahunkan ÷ 12</p>' +
          '</section>' +

          '<section class="ff-card lf-panel-liab ' + (ui.mobileTab === 'liab' ? 'is-mob-active' : '') + '">' +
            '<div class="lf-card-head">' +
              '<div><h3>Daftar Liabilitas</h3><div class="lf-sub">Cicilan/bln: ' + esc(fmtRp(summary.Total_Cicilan_Bulanan)) + ' • DSR: ' + fmtPct(summary.DSR_Pct, 1) + '</div></div>' +
              '<div class="lf-btn-row">' +
                '<button type="button" class="ff-btn ff-btn-outline ff-btn-sm" data-lf-action="open-strategy">Strategi</button>' +
                '<button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-lf-action="add-liab">+ Tambah Utang</button>' +
              '</div>' +
            '</div>' +
            '<div class="lf-table-wrap">' +
              '<table class="lf-table"><thead><tr><th>Liabilitas &amp; Progres</th><th>Sisa Pokok &amp; Detail</th><th>Aksi</th></tr></thead>' +
              '<tbody>' + liabRowsHtml + '</tbody>' +
              '<tfoot><tr><td><strong>TOTAL LIABILITAS</strong></td><td><strong>' + esc(fmtRp(summary.Total_Liabilitas)) + '</strong></td><td></td></tr></tfoot></table>' +
            '</div>' +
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
      '<div class="lf-modal-foot"><button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-lf-close>Tutup</button></div>',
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
      '<div class="lf-modal-foot"><button type="button" class="ff-btn ff-btn-ghost ff-btn-sm" data-lf-close>Batal</button><button type="submit" class="ff-btn ff-btn-primary ff-btn-sm">Simpan Aset</button></div>',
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
      '<div class="lf-modal-foot"><button type="button" class="ff-btn ff-btn-ghost ff-btn-sm" data-lf-close>Batal</button><button type="submit" class="ff-btn ff-btn-primary ff-btn-sm">Simpan Liabilitas</button></div>',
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

  // Override FF.renderInvestments agar seluruh navigasi existing tetap mulus
  FF.renderInvestments = renderInvestmentsV2;
  FF.renderInvestmentsV2 = renderInvestmentsV2;
})(window);
