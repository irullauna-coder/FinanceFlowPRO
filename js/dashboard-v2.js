/**
 * js/dashboard-v2.js — Launa Finance Pro V2.0
 * Redesign Dashboard Edisi Pink Mode Siang (Light) & Obsidian-Emerald (Dark).
 * Fitur: Hero Surplus Pink, SVG Sankey Aliran Uang, Bar Harian + Rentang (7 hr / 14 hr / Sebulan),
 *        Baterai 10 Sel Dana Darurat + Simulasi Tabung Sisa, Kalender Tagihan Mini & Transaksi Terbaru.
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});

  const ui = {
    dailyRange: 'month', // '7' | '14' | 'month'
    simAddSurplus: false
  };

  function esc(v) {
    return typeof FF.escapeHtml === 'function' ? FF.escapeHtml(v) : String(v == null ? '' : v);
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
    if (abs >= 1e6) return sign + 'Rp ' + (abs / 1e6).toFixed(abs >= 1e7 ? 1 : 2).replace('.', ',') + ' jt';
    if (abs >= 1e3) return sign + 'Rp ' + Math.round(abs / 1e3) + ' rb';
    return sign + 'Rp ' + Math.round(abs);
  }

  function fmtMonthName(ym) {
    const names = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const p = String(ym || '').split('-');
    if (p.length !== 2) return String(ym || '');
    return (names[Number(p[1]) - 1] || p[1]) + ' ' + p[0];
  }

  function fmtMonthShort(ym) {
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
    const p = String(ym || '').split('-');
    if (p.length !== 2) return String(ym || '');
    return (names[Number(p[1]) - 1] || p[1]) + ' ' + p[0];
  }

  function safeNum(v) {
    return typeof FF.safeNum === 'function' ? FF.safeNum(v, 0) : (Number(v) || 0);
  }

  function isExcluded(tx) {
    if (typeof FF.isExcludedFromCashflow === 'function') return FF.isExcludedFromCashflow(tx);
    const kat = String((tx && tx.Kategori) || '').toLowerCase();
    return kat === 'transfer' || kat === 'penyesuaian saldo' || Boolean(tx && tx.Transfer_Group_ID);
  }

  function buildExpenseList(txBulanIni) {
    const rawCats = Array.isArray(FF.state.pengeluaran_kategori) ? FF.state.pengeluaran_kategori : [];
    if (rawCats.length > 0) {
      return rawCats.map(function (c) {
        return {
          name: String(c.Kategori || c.kategori || 'Lainnya'),
          val: safeNum(c.Nominal !== undefined ? c.Nominal : c.nominal)
        };
      }).filter(function (c) { return c.val > 0; }).sort(function (a, b) { return b.val - a.val; });
    }
    const agg = {};
    txBulanIni.forEach(function (tx) {
      if (!tx || String(tx.Tipe || '').toUpperCase() !== 'EXPENSE' || isExcluded(tx)) return;
      const k = String(tx.Kategori || 'Lainnya');
      agg[k] = (agg[k] || 0) + safeNum(tx.Nominal);
    });
    return Object.keys(agg).map(function (k) {
      return { name: k, val: agg[k] };
    }).sort(function (a, b) { return b.val - a.val; });
  }

  /* =========================================================================
   * 1. PURE SVG SANKEY: UANG BULAN INI KE MANA?
   * ========================================================================= */
  function buildSankeySvg(income, expenseTotal, surplus, catList) {
    const topCats = catList.slice(0, 5);
    const restVal = catList.slice(5).reduce(function (acc, c) { return acc + c.val; }, 0);
    const nodes = topCats.map(function (c) {
      return { label: c.name, val: c.val, type: 'expense' };
    });
    if (restVal > 0) nodes.push({ label: 'Lainnya', val: restVal, type: 'expense' });
    if (surplus > 0) nodes.push({ label: 'Surplus (Sisa)', val: surplus, type: 'surplus' });

    const totalFlow = Math.max(income, nodes.reduce(function (a, b) { return a + b.val; }, 0), 1);
    const W = 520;
    const H = Math.max(210, nodes.length * 36 + 24);
    const leftX = 116;
    const leftW = 14;
    const rightX = 328;
    const rightW = 12;
    const gap = 8;
    const availH = H - 30 - gap * Math.max(0, nodes.length - 1);

    const srcTotalH = Math.max(70, availH * 0.88);
    const srcY0 = (H - srcTotalH) / 2;

    let curSrcY = srcY0;
    let curDstY = 15;
    let pathsHtml = '';
    let labelsHtml = '';

    nodes.forEach(function (n, idx) {
      const ratio = n.val / totalFlow;
      const dstH = Math.max(12, ratio * availH);
      const srcH = Math.max(4, ratio * srcTotalH);
      const sy1 = curSrcY;
      const sy2 = curSrcY + srcH;
      const dy1 = curDstY;
      const dy2 = curDstY + dstH;
      const cx = (leftX + leftW + rightX) / 2;

      const isSurplus = n.type === 'surplus';
      const strokeOpacity = isSurplus ? '0.88' : '0.45';
      const fillColor = isSurplus ? '#10B981' : (idx === 0 ? '#DB2777' : (idx === 1 ? '#EC4899' : '#F472B6'));
      const shortName = n.label.length > 16 ? n.label.slice(0, 15) + '…' : n.label;

      pathsHtml += '<path d="M ' + (leftX + leftW) + ' ' + sy1 +
        ' C ' + cx + ' ' + sy1 + ', ' + cx + ' ' + dy1 + ', ' + rightX + ' ' + dy1 +
        ' L ' + rightX + ' ' + dy2 +
        ' C ' + cx + ' ' + dy2 + ', ' + cx + ' ' + sy2 + ', ' + (leftX + leftW) + ' ' + sy2 +
        ' Z" fill="' + fillColor + '" fill-opacity="' + strokeOpacity + '" />';

      labelsHtml += '<rect x="' + rightX + '" y="' + dy1 + '" width="' + rightW + '" height="' + dstH + '" rx="3" fill="' + fillColor + '" />' +
        '<text x="' + (rightX + rightW + 8) + '" y="' + (dy1 + dstH / 2 + 4) + '" class="lf-sk-lbl ' + (isSurplus ? 'is-surplus' : '') + '">' +
        esc(shortName) + '</text>' +
        '<text x="' + (W - 4) + '" y="' + (dy1 + dstH / 2 + 4) + '" text-anchor="end" class="lf-sk-val ' + (isSurplus ? 'is-surplus' : '') + '">' +
        esc(fmtRpShort(n.val)) + '</text>';

      curSrcY += srcH;
      curDstY += dstH + gap;
    });

    if (nodes.length === 0) {
      return '<div class="ff-empty-state"><p>Belum ada arus pemasukan/pengeluaran bulan ini.</p></div>';
    }

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="lf-sankey-svg" role="img" aria-label="Aliran uang bulan ini">' +
      '<rect x="6" y="' + (srcY0 + srcTotalH / 2 - 28) + '" width="102" height="56" rx="10" class="lf-sk-src-box" />' +
      '<text x="57" y="' + (srcY0 + srcTotalH / 2 - 9) + '" text-anchor="middle" class="lf-sk-src-ttl">PEMASUKAN</text>' +
      '<text x="57" y="' + (srcY0 + srcTotalH / 2 + 12) + '" text-anchor="middle" class="lf-sk-src-val">' + esc(fmtRpShort(income)) + '</text>' +
      '<rect x="' + leftX + '" y="' + srcY0 + '" width="' + leftW + '" height="' + srcTotalH + '" rx="4" fill="#10B981" />' +
      pathsHtml +
      labelsHtml +
    '</svg>';
  }

  /* =========================================================================
   * 2. PENGELUARAN HARIAN (7 hr | 14 hr | Sebulan)
   * ========================================================================= */
  function buildDailyExpenseHtml(txBulanIni, activeYm) {
    const p = String(activeYm || '2026-08').split('-');
    const year = Number(p[0]) || 2026;
    const month = Number(p[1]) || 8;
    const daysInMonth = new Date(year, month, 0).getDate();
    const byDay = {};
    for (let d = 1; d <= daysInMonth; d++) byDay[d] = 0;

    txBulanIni.forEach(function (tx) {
      if (!tx || String(tx.Tipe || '').toUpperCase() !== 'EXPENSE' || isExcluded(tx)) return;
      const d = Number(String(tx.Tanggal || '').slice(8, 10));
      if (d >= 1 && d <= daysInMonth) byDay[d] += safeNum(tx.Nominal);
    });

    const startDay = ui.dailyRange === '7' ? Math.max(1, daysInMonth - 6)
      : (ui.dailyRange === '14' ? Math.max(1, daysInMonth - 13) : 1);
    const slice = [];
    let maxVal = 0;
    let totalRange = 0;
    let peakDay = startDay;
    for (let d = startDay; d <= daysInMonth; d++) {
      const v = byDay[d] || 0;
      slice.push({ day: d, val: v });
      totalRange += v;
      if (v > maxVal) { maxVal = v; peakDay = d; }
    }
    const avg = slice.length > 0 ? Math.round(totalRange / slice.length) : 0;
    const safeMax = Math.max(maxVal, 1);
    const shortMon = fmtMonthShort(activeYm).slice(0, 3);

    const barsHtml = slice.map(function (item) {
      const hPct = item.val > 0 ? Math.max(6, (item.val / safeMax) * 100) : 2;
      const isPeak = item.val > 0 && item.day === peakDay;
      return '<div class="lf-dbar-col" title="Tgl ' + item.day + ' ' + shortMon + ': ' + esc(fmtRp(item.val)) + '">' +
        '<div class="lf-dbar-fill' + (isPeak ? ' is-peak' : '') + (item.val === 0 ? ' is-zero' : '') + '" style="height:' + hPct + '%"></div>' +
      '</div>';
    }).join('');

    return '<div class="lf-daily-bars" role="img" aria-label="Grafik pengeluaran harian">' + barsHtml + '</div>' +
      '<div class="lf-daily-axis"><span>' + startDay + ' ' + esc(shortMon) + '</span><span>Rentang Tanggal (' + (ui.dailyRange === 'month' ? 'Sebulan' : ui.dailyRange + ' Hari') + ')</span><span>' + daysInMonth + ' ' + esc(shortMon) + '</span></div>' +
      '<div class="lf-daily-stats">' +
        '<div><span>Total Rentang</span><strong>' + esc(fmtRpShort(totalRange)) + '</strong></div>' +
        '<div><span>Rata-rata / hari</span><strong>' + esc(fmtRpShort(avg)) + '</strong></div>' +
        '<div><span>Puncak</span><strong>' + (maxVal > 0 ? peakDay + ' ' + esc(shortMon) : '—') + '</strong></div>' +
      '</div>';
  }

  /* =========================================================================
   * 3. BATERAI 10 SEL: DANA DARURAT (+ Simulasi Coba Tabung Sisa)
   * ========================================================================= */
  function buildBatteryCardHtml(surplus) {
    const goals = (FF.state.goals_tabungan || []).filter(function (g) {
      return g && String(g.Status || 'ACTIVE').toUpperCase() === 'ACTIVE';
    });
    if (!goals.length) {
      return '<div class="ff-card-head"><div><h3 class="ff-card-title">Dana Darurat (Baterai 10 Sel)</h3><p class="ff-card-sub">Belum ada target tabungan aktif</p></div></div>' +
        '<div class="ff-empty-state"><p>Buat target tabungan Dana Darurat untuk mengaktifkan indikator baterai 10 sel.</p>' +
        '<button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-action="new-goal">+ Buat Target</button></div>';
    }

    const goal = goals.find(function (g) {
      return String(g.Nama_Goal || '').toLowerCase().indexOf('dana darurat') !== -1;
    }) || goals[0];

    const target = Math.max(1, safeNum(goal.Nominal_Target));
    const current = Math.max(0, safeNum(goal.Nominal_Terkumpul));
    const addSim = (ui.simAddSurplus && surplus > 0) ? surplus : 0;
    const displayVal = Math.min(target, current + addSim);
    const pct = Math.min(100, (displayVal / target) * 100);
    const pctBase = Math.min(100, (current / target) * 100);
    const cellVal = target / 10;
    const filledCells = Math.floor(pctBase / 10);
    const simFilled = Math.floor(pct / 10);
    const kurang = Math.max(0, target - displayVal);

    let cellsHtml = '';
    for (let i = 0; i < 10; i++) {
      let cls = '';
      if (i < filledCells) cls = 'is-filled';
      else if (ui.simAddSurplus && i < simFilled) cls = 'is-sim';
      else if (i === filledCells && (pctBase % 10) >= 3) cls = 'is-partial';
      cellsHtml += '<div class="lf-bat-cell ' + cls + '" title="Sel ' + (i + 1) + ' (' + esc(fmtRpShort(cellVal)) + ')"></div>';
    }

    return '<div class="ff-card-head">' +
        '<div><h3 class="ff-card-title">' + esc(goal.Nama_Goal) + ' (Baterai 10 Sel)</h3><p class="ff-card-sub">Target ' + esc(fmtRp(target)) + ' • 1 sel = ' + esc(fmtRpShort(cellVal)) + '</p></div>' +
        '<span class="lf-bat-pct">' + pct.toFixed(1).replace('.', ',') + '% terkumpul</span>' +
      '</div>' +
      '<div class="lf-bat-top-vals"><strong>' + esc(fmtRp(displayVal)) + '</strong><span>Kurang ' + esc(fmtRp(kurang)) + '</span></div>' +
      '<div class="lf-bat-wrap"><div class="lf-bat-body">' + cellsHtml + '</div><div class="lf-bat-cap"></div></div>' +
      '<div class="lf-bat-foot">' +
        '<span class="lf-card-sub">' + (surplus > 0
          ? 'Jika surplus ' + esc(fmtRpShort(surplus)) + ' ditabung → naik ke ' + Math.min(100, ((current + surplus) / target) * 100).toFixed(1).replace('.', ',') + '%.'
          : 'Catat surplus bulan ini untuk simulasi pengisian baterai.') + '</span>' +
        (surplus > 0
          ? '<button type="button" class="lf-sim-btn' + (ui.simAddSurplus ? ' is-active' : '') + '" data-d2-action="toggle-sim">' + (ui.simAddSurplus ? '✓ Simulasi Aktif' : 'Coba tabung sisa') + '</button>'
          : '') +
      '</div>';
  }

  /* =========================================================================
   * 4. MINI KALENDER TAGIHAN MENDATANG
   * ========================================================================= */
  function buildMiniCalendarHtml(activeYm) {
    const bills = (FF.state.tagihan_rutin || []).filter(function (b) {
      return b && String(b.Status || 'ACTIVE').toUpperCase() === 'ACTIVE' &&
        String(b.Status_Bayar || '').toLowerCase() === 'pending';
    });

    // Pilih bulan tagihan terdekat jika ada tagihan pending di bulan depan
    let calYm = activeYm;
    if (bills.length > 0) {
      const firstDate = String(bills[0].Tgl_Jatuh_Tempo || '');
      if (/^\d{4}-\d{2}/.test(firstDate)) calYm = firstDate.slice(0, 7);
    }

    const p = String(calYm).split('-');
    const year = Number(p[0]) || 2026;
    const month = Number(p[1]) || 9;
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstDow = (new Date(year, month - 1, 1).getDay() + 6) % 7; // Senin = 0

    const byDay = {};
    let totalPending = 0;
    bills.forEach(function (b) {
      const nom = safeNum(b.Nominal);
      totalPending += nom;
      const dt = String(b.Tgl_Jatuh_Tempo || '');
      if (dt.slice(0, 7) !== calYm) return;
      const d = Number(dt.slice(8, 10));
      if (!byDay[d]) byDay[d] = { sum: 0, isCc: false, count: 0 };
      byDay[d].sum += nom;
      byDay[d].count += 1;
      if (String(b.Jenis || '') === 'CC_PayLater') byDay[d].isCc = true;
    });

    const dows = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    let cells = dows.map(function (w) { return '<div class="lf-cal-dow">' + w + '</div>'; }).join('');
    for (let i = 0; i < firstDow; i++) cells += '<div class="lf-cal-cell is-empty"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
      const info = byDay[d];
      cells += '<div class="lf-cal-cell' + (info ? ' has-bill' : '') + (info && info.isCc ? ' is-cc' : '') + '">' +
        '<span class="lf-cal-num">' + d + '</span>' +
        (info ? '<span class="lf-cal-pill">' + (info.isCc ? 'CC ' : '') + esc(fmtRpShort(info.sum).replace('Rp ', '')) + '</span>' : '') +
      '</div>';
    }

    return '<div class="ff-card-head">' +
        '<div><h3 class="ff-card-title">Tagihan Mendatang — ' + esc(fmtMonthName(calYm)) + '</h3><p class="ff-card-sub">Total pending: ' + esc(fmtRp(totalPending)) + ' (' + bills.length + ' tagihan)</p></div>' +
        '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goto-view" data-view="bills">Semua →</button>' +
      '</div>' +
      '<div class="lf-cal-grid">' + cells + '</div>';
  }

  /* =========================================================================
   * 5. TRANSAKSI TERBARU
   * ========================================================================= */
  function buildRecentTxHtml(txBulanIni) {
    const list = txBulanIni.slice(0, 6);
    if (!list.length) {
      return '<div class="ff-empty-state"><p>Belum ada transaksi pada periode ini.</p></div>';
    }
    return '<div class="lf-table-wrap"><table class="lf-table">' +
      '<thead><tr><th>Transaksi</th><th>Kategori &amp; Akun</th><th>Tipe</th><th class="num">Nominal</th></tr></thead>' +
      '<tbody>' + list.map(function (tx) {
        const isInc = String(tx.Tipe || '').toUpperCase() === 'INCOME';
        const isTrf = isExcluded(tx);
        const cls = isTrf ? 'is-trf' : (isInc ? 'is-inc' : 'is-exp');
        const badge = isTrf ? 'Transfer' : (isInc ? 'Income' : 'Expense');
        const sign = isTrf ? '' : (isInc ? '+' : '-');
        return '<tr>' +
          '<td><strong>' + esc(tx.Catatan || tx.Kategori || '-') + '</strong><div class="lf-sub">' + esc(tx.Tanggal || '') + '</div></td>' +
          '<td>' + esc(tx.Kategori || '-') + ' · ' + esc(tx.Nama_Akun || tx.ID_Akun || '-') + '</td>' +
          '<td><span class="lf-tx-pill ' + cls + '">' + badge + '</span></td>' +
          '<td class="num ' + (isTrf ? '' : (isInc ? 'ff-amt-income' : 'ff-amt-expense')) + '"><strong>' + sign + esc(fmtRp(tx.Nominal)) + '</strong></td>' +
        '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* =========================================================================
   * 6. MAIN RENDER: FF.renderDashboard
   * ========================================================================= */
  function renderDashboardV2(containerArg) {
    const container = containerArg || document.getElementById('view-dashboard');
    if (!container) return;

    const kpi = (FF.state && FF.state.dashboard_kpi) || {};
    const activeYm = (typeof FF.getActiveMonth === 'function' ? FF.getActiveMonth('active') : null) || FF.state.bulanAktif || '2026-08';
    const txBulanIni = Array.isArray(FF.state.log_transaksi_bulan_ini) ? FF.state.log_transaksi_bulan_ini : [];
    const income = safeNum(kpi.pemasukan_bulan_ini);
    const expense = safeNum(kpi.pengeluaran_bulan_ini);
    const surplus = safeNum(kpi.surplus_bulan_ini !== undefined ? kpi.surplus_bulan_ini : (income - expense));
    const savePct = income > 0 ? ((surplus / income) * 100) : 0;
    const outPct = income > 0 ? ((expense / income) * 100) : 0;
    const catList = buildExpenseList(txBulanIni);

    container.innerHTML =
      '<div class="lf-dash">' +
        '<section class="ff-view-header">' +
          '<div>' +
            '<h2 class="ff-view-title">Ringkasan Keuangan</h2>' +
            '<p class="ff-view-sub">' + esc(fmtMonthName(activeYm)) + ' · ' + esc(safeNum(kpi.jumlah_transaksi_bulan_ini || txBulanIni.length)) + ' transaksi tercatat</p>' +
          '</div>' +
          '<div class="ff-header-actions">' +
            '<button type="button" class="ff-btn ff-btn-primary" data-action="new-tx">+ Tambah Transaksi</button>' +
          '</div>' +
        '</section>' +

        // BARIS 1: HERO SURPLUS PINK + 4 KPI
        '<div class="lf-d-kpi-row">' +
          '<article class="lf-d-hero">' +
            '<div class="lf-d-hero-lbl">' + (surplus >= 0 ? 'Surplus Bulan Ini (Sisa Bersih)' : 'Defisit Bulan Ini') + '</div>' +
            '<div class="lf-d-hero-val">' + esc(fmtRp(surplus)) + '</div>' +
            '<div class="lf-d-hero-sub">' + savePct.toFixed(1).replace('.', ',') + '% dari uang masuk ' + esc(fmtRpShort(income)) + '</div>' +
          '</article>' +
          '<article class="ff-kpi-card">' +
            '<div class="ff-kpi-label">Nilai Kekayaan Bersih</div>' +
            '<div class="ff-kpi-val">' + esc(fmtRp(kpi.nilai_kekayaan)) + '</div>' +
            '<div class="ff-kpi-sub">Aset dikurangi kewajiban CC</div>' +
          '</article>' +
          '<article class="ff-kpi-card">' +
            '<div class="ff-kpi-label">Total Saldo Non-Utang</div>' +
            '<div class="ff-kpi-val">' + esc(fmtRp(kpi.total_saldo_non_utang)) + '</div>' +
            '<div class="ff-kpi-sub">Kas, bank &amp; e-wallet aktif</div>' +
          '</article>' +
          '<article class="ff-kpi-card">' +
            '<div class="ff-kpi-label">Nilai Investasi</div>' +
            '<div class="ff-kpi-val ff-amt-income">' + esc(fmtRp(kpi.total_nilai_investasi)) + '</div>' +
            '<div class="ff-kpi-sub">Portofolio investasi aktif</div>' +
          '</article>' +
          '<article class="ff-kpi-card">' +
            '<div class="ff-kpi-label">Kewajiban CC / PayLater</div>' +
            '<div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(kpi.total_kewajiban_cc)) + '</div>' +
            '<div class="ff-kpi-sub">Saldo terutang berjalan</div>' +
          '</article>' +
        '</div>' +

        // BARIS 2: SANKEY + PENGELUARAN HARIAN
        '<div class="lf-d-mid-grid">' +
          '<article class="ff-card">' +
            '<div class="ff-card-head">' +
              '<div><h3 class="ff-card-title">Uang Bulan Ini Ke Mana (Grafik Aliran)</h3><p class="ff-card-sub">Pemasukan ' + esc(fmtRp(income)) + ' terbagi ke kategori &amp; sisa</p></div>' +
              '<span class="lf-sk-pct-badge">' + outPct.toFixed(1).replace('.', ',') + '% keluar</span>' +
            '</div>' +
            buildSankeySvg(income, expense, surplus, catList) +
            '<div class="lf-sk-legend"><span class="is-s">● Hijau = masih tersisa (Surplus)</span><span class="is-e">● Pink = sudah keluar</span></div>' +
          '</article>' +

          '<article class="ff-card">' +
            '<div class="ff-card-head">' +
              '<div><h3 class="ff-card-title">Pengeluaran Harian</h3><p class="ff-card-sub">Total ' + esc(fmtRp(expense)) + '</p></div>' +
              '<div class="ff-seg-group">' +
                '<button type="button" class="ff-seg-btn' + (ui.dailyRange === '7' ? ' is-active' : '') + '" data-d2-range="7">7 hr</button>' +
                '<button type="button" class="ff-seg-btn' + (ui.dailyRange === '14' ? ' is-active' : '') + '" data-d2-range="14">14 hr</button>' +
                '<button type="button" class="ff-seg-btn' + (ui.dailyRange === 'month' ? ' is-active' : '') + '" data-d2-range="month">Sebulan</button>' +
              '</div>' +
            '</div>' +
            buildDailyExpenseHtml(txBulanIni, activeYm) +
          '</article>' +
        '</div>' +

        // BARIS 3: BATERAI 10 SEL + MINI KALENDER
        '<div class="ff-grid-2">' +
          '<article class="ff-card">' + buildBatteryCardHtml(surplus) + '</article>' +
          '<article class="ff-card">' + buildMiniCalendarHtml(activeYm) + '</article>' +
        '</div>' +

        // BARIS 4: TRANSAKSI TERBARU
        '<article class="ff-card">' +
          '<div class="ff-card-head">' +
            '<div><h3 class="ff-card-title">Transaksi Terbaru</h3><p class="ff-card-sub">Diperbarui otomatis dari Log_Transaksi</p></div>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goto-view" data-view="history">Lihat semua →</button>' +
          '</div>' +
          buildRecentTxHtml(txBulanIni) +
        '</article>' +
      '</div>';

    container.querySelectorAll('[data-d2-range]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        ui.dailyRange = btn.getAttribute('data-d2-range');
        renderDashboardV2(container);
      });
    });
    const simBtn = container.querySelector('[data-d2-action="toggle-sim"]');
    if (simBtn) {
      simBtn.addEventListener('click', function () {
        ui.simAddSurplus = !ui.simAddSurplus;
        renderDashboardV2(container);
      });
    }
  }

  FF.renderDashboard = renderDashboardV2;
  FF.renderDashboardV2 = renderDashboardV2;
})(window);
