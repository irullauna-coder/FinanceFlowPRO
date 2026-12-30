/**
 * js/modules-v2.js — Launa Finance Pro V2.0 (Fase 2)
 * Redesign Pink Mode Siang (Light) & Obsidian-Emerald (Dark) untuk:
 *   1. Daftar Akun       -> FF.renderAccounts(container)
 *   2. Target Tabungan   -> FF.renderGoals(container)     [Metafora Baterai 10 Sel]
 *   3. Tagihan Rutin     -> FF.renderBills(container)     [Kalender Jatuh Tempo]
 *   4. Budgeting         -> FF.renderBudget(container)    [5 Gelas Koin + Slider Hemat]
 *   5. Panduan           -> FF.renderGuide(container)     [Grid Pintasan + Akordeon Semantik]
 * Seluruh data-action CRUD tetap 100% kompatibel dengan crud-tx-akun.js & crud-modules-settings.js.
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});

  const ui = {
    accFilter: 'ALL',
    simGoalId: null,
    budgetCutPct: 15,
    openGuideIdx: 0
  };

  function esc(v) {
    return typeof FF.escapeHtml === 'function' ? FF.escapeHtml(v) : String(v == null ? '' : v);
  }

  function isHidden() {
    return Boolean(FF.state && FF.state.hideBalances);
  }

  function safeNum(v) {
    return typeof FF.safeNum === 'function' ? FF.safeNum(v, 0) : (Number(v) || 0);
  }

  function isActive(row) {
    return row && String(row.Status || 'ACTIVE').trim().toUpperCase() === 'ACTIVE';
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

  /* =========================================================================
   * 1. DAFTAR AKUN (Hero Kekayaan Bersih Pink + Bar Komposisi Terpadu)
   * ========================================================================= */
  function renderAccountsV2(containerArg) {
    const container = containerArg || document.getElementById('view-accounts');
    if (!container) return;

    const kpi = (FF.state && FF.state.dashboard_kpi) || {};
    const allAkun = (FF.state.master_akun || []).filter(isActive);
    const filtered = ui.accFilter === 'ALL'
      ? allAkun
      : allAkun.filter(function (a) { return String(a.Tipe || '').trim() === ui.accFilter; });

    let bankEwallet = 0;
    let tunai = 0;
    let ccNeg = 0;
    allAkun.forEach(function (a) {
      const s = safeNum(a.Saldo_Saat_Ini);
      if (a.Tipe === 'Kartu Kredit') { if (s < 0) ccNeg += Math.abs(s); }
      else if (a.Tipe === 'Tunai') tunai += s;
      else bankEwallet += s;
    });
    const investVal = safeNum(kpi.total_nilai_investasi);
    const posBank = Math.max(0, bankEwallet);
    const posInv = Math.max(0, investVal);
    const grossPos = Math.max(1, posBank + posInv);
    const bankPct = (posBank / grossPos) * 100;
    const invPct = (posInv / grossPos) * 100;
    const negTotal = Math.min(0, tunai) - ccNeg;
    const netWorth = safeNum(kpi.nilai_kekayaan);
    const nonDebt = safeNum(kpi.total_saldo_non_utang);
    const ccTotal = safeNum(kpi.total_kewajiban_cc);

    const tabs = ['ALL', 'Bank', 'E-Wallet', 'Kartu Kredit', 'Tunai'];
    const tabLabels = { ALL: 'Semua (' + allAkun.length + ')', Bank: 'Bank', 'E-Wallet': 'E-Wallet', 'Kartu Kredit': 'Kartu Kredit', Tunai: 'Tunai' };

    const rowsHtml = filtered.length === 0
      ? '<tr><td colspan="6"><div class="ff-empty-state"><p>Tidak ada akun pada kategori ini.</p></div></td></tr>'
      : filtered.map(function (a) {
          const saldo = safeNum(a.Saldo_Saat_Ini);
          const isNeg = saldo < 0;
          const isCc = a.Tipe === 'Kartu Kredit';
          const porsi = safeNum(a.Porsi_Pct);
          const statusChip = isCc
            ? '<span class="lf-m2-chip is-cc">Kartu Kredit</span>'
            : (isNeg ? '<span class="lf-m2-chip is-warn">Perlu koreksi</span>'
              : '<div class="lf-m2-porsi"><span style="width:' + Math.min(100, Math.max(0, porsi)) + '%"></span></div>');

          return '<tr>' +
            '<td><strong>' + esc(a.Nama_Akun) + '</strong><div class="lf-sub">' + esc(a.ID_Akun) + '</div></td>' +
            '<td><span class="lf-m2-type">' + esc(a.Tipe) + '</span></td>' +
            '<td class="num">' + esc(fmtRp(a.Saldo_Awal)) + '</td>' +
            '<td class="num ' + (isNeg ? 'ff-amt-expense' : '') + '"><strong>' + esc(fmtRp(saldo)) + '</strong></td>' +
            '<td>' + statusChip + '</td>' +
            '<td class="lf-actions">' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="transfer-from-account" data-id="' + esc(a.ID_Akun) + '">Transfer</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="adjust-balance" data-id="' + esc(a.ID_Akun) + '">' + (isNeg ? 'Sesuaikan' : 'Saldo') + '</button>' +
              '<button type="button" class="lf-icon-btn" data-action="edit-account" data-id="' + esc(a.ID_Akun) + '" title="Edit">✎</button>' +
              '<button type="button" class="lf-icon-btn is-danger" data-action="delete-account" data-id="' + esc(a.ID_Akun) + '" title="Hapus">✕</button>' +
            '</td>' +
          '</tr>';
        }).join('');

    container.innerHTML =
      '<div class="lf-dash">' +
        '<section class="ff-view-header">' +
          '<div><h2 class="ff-view-title">Daftar Akun</h2><p class="ff-view-sub">' + allAkun.length + ' akun aktif • Dominasi Pink Mode Siang &amp; indikator saldo negatif semantik</p></div>' +
          '<div class="ff-header-actions">' +
            '<button type="button" class="ff-btn ff-btn-outline" data-action="new-transfer">⇄ Transfer Dana</button>' +
            '<button type="button" class="ff-btn ff-btn-primary" data-action="new-account">+ Tambah Akun</button>' +
          '</div>' +
        '</section>' +

        '<div class="lf-m2-kpi4">' +
          '<article class="lf-d-hero"><div class="lf-d-hero-lbl">Kekayaan Bersih</div><div class="lf-d-hero-val">' + esc(fmtRp(netWorth)) + '</div><div class="lf-d-hero-sub">Total aset dikurangi kewajiban CC</div></article>' +
          '<article class="ff-kpi-card"><div class="ff-kpi-label">Saldo Non-Utang</div><div class="ff-kpi-val">' + esc(fmtRp(nonDebt)) + '</div><div class="ff-kpi-sub">Kas, bank &amp; e-wallet aktif</div></article>' +
          '<article class="ff-kpi-card"><div class="ff-kpi-label">Nilai Investasi</div><div class="ff-kpi-val ff-amt-income">' + esc(fmtRp(investVal)) + '</div><div class="ff-kpi-sub">Portofolio investasi aktif</div></article>' +
          '<article class="ff-kpi-card"><div class="ff-kpi-label">Kewajiban CC</div><div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(ccTotal)) + '</div><div class="ff-kpi-sub">Saldo kartu kredit terpakai</div></article>' +
        '</div>' +

        '<article class="ff-card">' +
          '<div class="ff-card-head"><div><h3 class="ff-card-title">Komposisi Likuiditas &amp; Aset</h3><p class="ff-card-sub">Satu bar proporsi menggantikan warna-warni acak</p></div><strong class="lf-m2-gross">Total Gross: ' + esc(fmtRp(posBank + posInv)) + '</strong></div>' +
          '<div class="lf-m2-comp-bar">' +
            '<span class="is-bank" style="width:' + bankPct + '%"></span>' +
            '<span class="is-inv" style="width:' + invPct + '%"></span>' +
          '</div>' +
          '<div class="lf-comp-legend" style="border-top:0;padding-top:8px">' +
            '<span><i style="background:#ec4899"></i>Bank &amp; E-Wallet: ' + bankPct.toFixed(1).replace('.', ',') + '%</span>' +
            '<span><i style="background:#10b981"></i>Investasi: ' + invPct.toFixed(1).replace('.', ',') + '%</span>' +
            (negTotal < 0 ? '<span><i style="background:#dc2626"></i>Minus Tunai/CC: ' + esc(fmtRpShort(negTotal)) + '</span>' : '') +
          '</div>' +
        '</article>' +

        '<article class="ff-card">' +
          '<div class="ff-card-head">' +
            '<div class="ff-seg-group">' + tabs.map(function (t) {
              return '<button type="button" class="ff-seg-btn' + (ui.accFilter === t ? ' is-active' : '') + '" data-m2-acc="' + esc(t) + '">' + esc(tabLabels[t]) + '</button>';
            }).join('') + '</div>' +
          '</div>' +
          '<div class="lf-table-wrap"><table class="lf-table"><thead><tr><th>Akun</th><th>Tipe</th><th class="num">Saldo Awal</th><th class="num">Saldo Saat Ini</th><th>Porsi / Status</th><th>Aksi</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
        '</article>' +
      '</div>';

    container.querySelectorAll('[data-m2-acc]').forEach(function (b) {
      b.addEventListener('click', function () {
        ui.accFilter = b.getAttribute('data-m2-acc');
        renderAccountsV2(container);
      });
    });
  }

  /* =========================================================================
   * 2. TARGET TABUNGAN (Metafora Baterai 10 Sel + Simulasi Tabung Sisa)
   * ========================================================================= */
  function renderGoalsV2(containerArg) {
    const container = containerArg || document.getElementById('view-goals');
    if (!container) return;

    const kpi = (FF.state && FF.state.dashboard_kpi) || {};
    const surplus = Math.max(0, safeNum(kpi.surplus_bulan_ini));
    const goals = (FF.state.goals_tabungan || []).filter(isActive);

    let totalTerkumpul = 0;
    let totalTarget = 0;
    let doneCount = 0;
    goals.forEach(function (g) {
      const t = safeNum(g.Nominal_Target);
      const cur = safeNum(g.Nominal_Terkumpul);
      totalTarget += t;
      totalTerkumpul += cur;
      if (t > 0 && cur >= t) doneCount++;
    });
    const kekurangan = Math.max(0, totalTarget - totalTerkumpul);
    const totalPct = totalTarget > 0 ? (totalTerkumpul / totalTarget) * 100 : 0;

    const cardsHtml = goals.length === 0
      ? '<article class="ff-card"><div class="ff-empty-state"><p>Belum ada target tabungan. Klik <strong>+ Buat Target</strong> untuk memulai.</p></div></article>'
      : goals.map(function (g) {
          const target = Math.max(1, safeNum(g.Nominal_Target));
          const baseCur = Math.max(0, safeNum(g.Nominal_Terkumpul));
          const isDone = baseCur >= target;
          const isSim = ui.simGoalId === g.ID_Goal && !isDone && surplus > 0;
          const dispCur = isSim ? Math.min(target, baseCur + surplus) : baseCur;
          const pctBase = Math.min(100, (baseCur / target) * 100);
          const pctDisp = Math.min(100, (dispCur / target) * 100);
          const filled = Math.floor(pctBase / 10);
          const simFilled = Math.floor(pctDisp / 10);
          const cellVal = target / 10;
          const sisa = Math.max(0, target - dispCur);

          let cells = '';
          for (let i = 0; i < 10; i++) {
            let cls = '';
            if (isDone) cls = 'is-done';
            else if (i < filled) cls = 'is-filled';
            else if (isSim && i < simFilled) cls = 'is-sim';
            else if (i === filled && (pctBase % 10) >= 3) cls = 'is-partial';
            cells += '<div class="lf-bat-cell ' + cls + '" title="Sel ' + (i + 1) + ' (' + esc(fmtRpShort(cellVal)) + ')"></div>';
          }

          return '<article class="ff-card lf-goal-card">' +
            '<div class="ff-card-head">' +
              '<div><h3 class="ff-card-title">' + esc(g.Nama_Goal) + '</h3><p class="ff-card-sub">Tenggat ' + esc(g.Tenggat_Bulan_Tahun || '-') + ' • 1 sel = ' + esc(fmtRpShort(cellVal)) + '</p></div>' +
              '<span class="lf-bat-pct' + (isDone ? ' is-done' : '') + '">' + (isDone ? '100% Tercapai' : pctDisp.toFixed(1).replace('.', ',') + '%') + '</span>' +
            '</div>' +
            '<div class="lf-bat-top-vals"><strong>' + esc(fmtRp(dispCur)) + ' <small>/ ' + esc(fmtRpShort(target)) + '</small></strong><span>' + (isDone ? 'Target terpenuhi!' : 'Kurang ' + esc(fmtRpShort(sisa))) + '</span></div>' +
            '<div class="lf-bat-wrap"><div class="lf-bat-body">' + cells + '</div><div class="lf-bat-cap"></div></div>' +
            '<div class="lf-m2-goal-actions">' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-primary" data-action="goal-add" data-id="' + esc(g.ID_Goal) + '">+ Tambah Dana</button>' +
              (!isDone && surplus > 0 ? '<button type="button" class="lf-sim-btn' + (isSim ? ' is-active' : '') + '" data-m2-sim-goal="' + esc(g.ID_Goal) + '">' + (isSim ? '✓ Simulasi' : 'Coba tabung sisa') + '</button>' : '') +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goal-withdraw" data-id="' + esc(g.ID_Goal) + '">Tarik</button>' +
              '<button type="button" class="lf-icon-btn" data-action="edit-goal" data-id="' + esc(g.ID_Goal) + '" title="Edit">✎</button>' +
              '<button type="button" class="lf-icon-btn is-danger" data-action="delete-goal" data-id="' + esc(g.ID_Goal) + '" title="Hapus">✕</button>' +
            '</div>' +
          '</article>';
        }).join('');

    container.innerHTML =
      '<div class="lf-dash">' +
        '<section class="ff-view-header">' +
          '<div><h2 class="ff-view-title">Target Tabungan (Metafora Baterai)</h2><p class="ff-view-sub">' + goals.length + ' target aktif • Setiap target dibagi menjadi 10 sel konkret</p></div>' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="new-goal">+ Buat Target</button>' +
        '</section>' +

        '<div class="lf-m2-kpi3">' +
          '<article class="lf-d-hero"><div class="lf-d-hero-lbl">Total Terkumpul</div><div class="lf-d-hero-val">' + esc(fmtRp(totalTerkumpul)) + '</div><div class="lf-d-hero-sub">' + totalPct.toFixed(1).replace('.', ',') + '% dari total target ' + esc(fmtRp(totalTarget)) + '</div></article>' +
          '<article class="ff-kpi-card"><div class="ff-kpi-label">Kekurangan Total</div><div class="ff-kpi-val">' + esc(fmtRp(kekurangan)) + '</div><div class="ff-kpi-sub">' + Math.max(0, goals.length - doneCount) + ' target masih berjalan</div></article>' +
          '<article class="ff-kpi-card"><div class="ff-kpi-label">Target Tercapai</div><div class="ff-kpi-val ff-amt-income">' + doneCount + '/' + goals.length + ' Target</div><div class="ff-kpi-sub">Progress selesai 100%</div></article>' +
        '</div>' +

        '<div class="lf-m2-goal-grid">' + cardsHtml + '</div>' +
      '</div>';

    container.querySelectorAll('[data-m2-sim-goal]').forEach(function (b) {
      b.addEventListener('click', function () {
        const gid = b.getAttribute('data-m2-sim-goal');
        ui.simGoalId = ui.simGoalId === gid ? null : gid;
        renderGoalsV2(container);
      });
    });
  }

  /* =========================================================================
   * 3. TAGIHAN RUTIN (Kalender Jatuh Tempo + Hero Pending Pink)
   * ========================================================================= */
  function renderBillsV2(containerArg) {
    const container = containerArg || document.getElementById('view-bills');
    if (!container) return;

    const bills = (FF.state.tagihan_rutin || []).filter(isActive);
    const pendingBills = bills.filter(function (b) { return String(b.Status_Bayar || '').toLowerCase() === 'pending'; });
    let ccPend = 0, rutinPend = 0;
    pendingBills.forEach(function (b) {
      const n = safeNum(b.Nominal);
      if (b.Jenis === 'CC_PayLater') ccPend += n;
      else rutinPend += n;
    });
    const totalPend = ccPend + rutinPend;

    // Pilih bulan kalender dari tagihan pertama atau bulan aktif
    let calYm = (typeof FF.getActiveMonth === 'function' ? FF.getActiveMonth('active') : null) || '2026-09';
    if (pendingBills.length > 0 && /^\d{4}-\d{2}/.test(String(pendingBills[0].Tgl_Jatuh_Tempo || ''))) {
      calYm = String(pendingBills[0].Tgl_Jatuh_Tempo).slice(0, 7);
    }
    const p = calYm.split('-');
    const year = Number(p[0]) || 2026;
    const month = Number(p[1]) || 9;
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstDow = (new Date(year, month - 1, 1).getDay() + 6) % 7;

    const byDay = {};
    pendingBills.forEach(function (b) {
      const dt = String(b.Tgl_Jatuh_Tempo || '');
      if (dt.slice(0, 7) !== calYm) return;
      const d = Number(dt.slice(8, 10));
      if (!byDay[d]) byDay[d] = { sum: 0, isCc: false, count: 0 };
      byDay[d].sum += safeNum(b.Nominal);
      byDay[d].count++;
      if (b.Jenis === 'CC_PayLater') byDay[d].isCc = true;
    });

    const dows = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    let calHtml = dows.map(function (w) { return '<div class="lf-cal-dow">' + w + '</div>'; }).join('');
    for (let i = 0; i < firstDow; i++) calHtml += '<div class="lf-cal-cell is-empty"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
      const info = byDay[d];
      calHtml += '<div class="lf-cal-cell lf-cal-lg' + (info ? ' has-bill' : '') + (info && info.isCc ? ' is-cc' : '') + '">' +
        '<span class="lf-cal-num">' + d + '</span>' +
        (info ? '<span class="lf-cal-pill">' + (info.isCc ? 'CC ' : '') + esc(fmtRpShort(info.sum).replace('Rp ', '')) + '</span>' : '') +
      '</div>';
    }

    const rowsHtml = bills.length === 0
      ? '<tr><td colspan="6"><div class="ff-empty-state"><p>Belum ada tagihan rutin terdaftar.</p></div></td></tr>'
      : bills.map(function (b) {
          const isPaid = String(b.Status_Bayar || '').toLowerCase() === 'paid';
          const isCc = b.Jenis === 'CC_PayLater';
          return '<tr class="' + (isPaid ? 'lf-row-paid' : '') + '">' +
            '<td><strong>' + esc(b.Nama_Tagihan) + '</strong><div class="lf-sub">' + esc(b.Tgl_Jatuh_Tempo || '-') + ' • ' + esc(b.Frekuensi || 'Monthly') + '</div></td>' +
            '<td><span class="lf-m2-chip ' + (isCc ? 'is-cc' : 'is-pink') + '">' + esc(isCc ? 'CC/PayLater' : 'Rutin') + '</span></td>' +
            '<td>' + esc(b.ID_Akun_Default || '-') + '</td>' +
            '<td class="num"><strong>' + esc(fmtRp(b.Nominal)) + '</strong></td>' +
            '<td><span class="lf-m2-chip ' + (isPaid ? 'is-ok' : 'is-warn') + '">' + (isPaid ? 'Paid' : 'Pending') + '</span></td>' +
            '<td class="lf-actions">' +
              (!isPaid ? '<button type="button" class="ff-btn ff-btn-xs ff-btn-primary" data-action="pay-bill" data-id="' + esc(b.ID_Tagihan) + '">Bayar</button>'
                : '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="toggle-bill-paid" data-id="' + esc(b.ID_Tagihan) + '">Batal</button>') +
              '<button type="button" class="lf-icon-btn" data-action="edit-bill" data-id="' + esc(b.ID_Tagihan) + '" title="Edit">✎</button>' +
              '<button type="button" class="lf-icon-btn is-danger" data-action="delete-bill" data-id="' + esc(b.ID_Tagihan) + '" title="Hapus">✕</button>' +
            '</td>' +
          '</tr>';
        }).join('');

    container.innerHTML =
      '<div class="lf-dash">' +
        '<section class="ff-view-header">' +
          '<div><h2 class="ff-view-title">Tagihan Rutin</h2><p class="ff-view-sub">Kalender visual memperlihatkan penumpukan jatuh tempo • ' + pendingBills.length + ' belum dibayar</p></div>' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="new-bill">+ Tambah Tagihan</button>' +
        '</section>' +

        '<div class="lf-m2-bills-top">' +
          '<article class="ff-card">' +
            '<div class="ff-card-head"><div><h3 class="ff-card-title">Kalender Jatuh Tempo — ' + esc(fmtMonthName(calYm)) + '</h3><p class="ff-card-sub">Pink = Rutin • Merah = CC / PayLater</p></div></div>' +
            '<div class="lf-cal-grid">' + calHtml + '</div>' +
          '</article>' +
          '<div class="lf-m2-bill-kpis">' +
            '<article class="lf-d-hero"><div class="lf-d-hero-lbl">Total Tagihan Pending</div><div class="lf-d-hero-val">' + esc(fmtRp(totalPend)) + '</div><div class="lf-d-hero-sub">' + (totalPend > 0 ? Math.round((ccPend / totalPend) * 100) + '% CC/PayLater • ' + Math.round((rutinPend / totalPend) * 100) + '% Rutin' : 'Semua tagihan lunas!') + '</div></article>' +
            '<article class="ff-kpi-card"><div class="ff-kpi-label">CC / PayLater Pending</div><div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(ccPend)) + '</div><div class="ff-kpi-sub">Tagihan kartu kredit</div></article>' +
            '<article class="ff-kpi-card"><div class="ff-kpi-label">Tagihan Rutin Pending</div><div class="ff-kpi-val">' + esc(fmtRp(rutinPend)) + '</div><div class="ff-kpi-sub">Listrik, internet, sewa, dll.</div></article>' +
          '</div>' +
        '</div>' +

        '<article class="ff-card">' +
          '<div class="lf-table-wrap"><table class="lf-table"><thead><tr><th>Tagihan &amp; Jatuh Tempo</th><th>Jenis</th><th>Akun</th><th class="num">Nominal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
        '</article>' +
      '</div>';
  }

  /* =========================================================================
   * 4. BUDGETING & PREDIKSI (5 Gelas Koin + Slider Simulasi Hemat)
   * ========================================================================= */
  function renderBudgetV2(containerArg) {
    const container = containerArg || document.getElementById('view-budget');
    if (!container) return;

    const activeYm = (typeof FF.getActiveMonth === 'function' ? FF.getActiveMonth('budget') : null) || FF.state.bulanAktif || '2026-08';
    const kpi = (FF.state && FF.state.dashboard_kpi) || {};
    const budgets = (FF.state.budgeting_bulanan || []).filter(function (b) {
      return isActive(b) && (!b.Bulan_YYYY_MM || b.Bulan_YYYY_MM === activeYm);
    });

    let totalBatas = 0, totalReal = 0, overCount = 0;
    budgets.forEach(function (b) {
      totalBatas += safeNum(b.Batas_Budget);
      totalReal += safeNum(b.Realisasi);
      if (safeNum(b.Realisasi) > safeNum(b.Batas_Budget)) overCount++;
    });
    const sisaBudget = totalBatas - totalReal;
    const totalPct = totalBatas > 0 ? (totalReal / totalBatas) * 100 : 0;
    const estExp = Math.max(totalReal, safeNum(kpi.pengeluaran_bulan_ini));
    const estInc = safeNum(kpi.pemasukan_bulan_ini);
    const avgDaily = Math.round(estExp / 30);

    const cutVal = Math.round(estExp * (ui.budgetCutPct / 100));
    const newExp = Math.max(0, estExp - cutVal);
    const newSurplus = Math.round(estInc - newExp);

    const jarsHtml = budgets.length === 0
      ? '<div class="ff-empty-state"><p>Belum ada anggaran bulan ini. Klik <strong>+ Atur Budget</strong> atau <strong>Salin Bulan Lalu</strong>.</p></div>'
      : budgets.slice(0, 6).map(function (b) {
          const batas = Math.max(1, safeNum(b.Batas_Budget));
          const real = Math.max(0, safeNum(b.Realisasi));
          const pct = Math.min(100, (real / batas) * 100);
          const isOver = real > batas;
          const isWarn = !isOver && pct >= 85;
          const coinCount = Math.min(12, Math.max(0, Math.round(real / 200000)));
          const maxCoins = Math.min(12, Math.max(1, Math.round(batas / 200000)));
          const cls = isOver ? 'is-over' : (isWarn ? 'is-warn' : 'is-safe');

          let coins = '';
          for (let i = 0; i < Math.min(maxCoins, 12); i++) {
            coins += '<div class="lf-coin' + (i < coinCount ? ' is-filled' : '') + '"></div>';
          }
          const shortName = String(b.Nama_Kategori || '').length > 14 ? String(b.Nama_Kategori).slice(0, 13) + '…' : String(b.Nama_Kategori || '');

          return '<div class="lf-jar-col ' + cls + '">' +
            '<div class="lf-jar-pct">' + ((real / batas) * 100).toFixed(1).replace('.', ',') + '%</div>' +
            '<div class="lf-jar">' + coins + '</div>' +
            '<div class="lf-jar-name" title="' + esc(b.Nama_Kategori) + '">' + esc(shortName) + '</div>' +
            '<div class="lf-jar-sub">' + esc(fmtRpShort(real)) + ' / ' + esc(fmtRpShort(batas)) + '</div>' +
            '<div class="lf-actions" style="justify-content:center;margin-top:4px">' +
              '<button type="button" class="lf-icon-btn" data-action="edit-budget" data-id="' + esc(b.ID_Budget) + '" title="Edit">✎</button>' +
              '<button type="button" class="lf-icon-btn is-danger" data-action="delete-budget" data-id="' + esc(b.ID_Budget) + '" title="Hapus">✕</button>' +
            '</div>' +
          '</div>';
        }).join('');

    container.innerHTML =
      '<div class="lf-dash">' +
        '<section class="ff-view-header">' +
          '<div><h2 class="ff-view-title">Budgeting &amp; Prediksi (Gelas Koin)</h2><p class="ff-view-sub">Tinggi gelas = batas anggaran • 1 koin ≈ Rp 200.000 • Periode ' + esc(fmtMonthName(activeYm)) + '</p></div>' +
          '<div class="ff-header-actions">' +
            '<button type="button" class="ff-btn ff-btn-outline" data-action="copy-budget-prev">Salin Bulan Lalu</button>' +
            '<button type="button" class="ff-btn ff-btn-primary" data-action="new-budget">+ Atur Budget</button>' +
          '</div>' +
        '</section>' +

        '<div class="lf-m2-kpi4">' +
          '<article class="lf-d-hero"><div class="lf-d-hero-lbl">Total Terpakai</div><div class="lf-d-hero-val">' + totalPct.toFixed(1).replace('.', ',') + '%</div><div class="lf-d-hero-sub">' + esc(fmtRp(totalReal)) + ' dari ' + esc(fmtRp(totalBatas)) + '</div></article>' +
          '<article class="ff-kpi-card"><div class="ff-kpi-label">Batas Total Budget</div><div class="ff-kpi-val">' + esc(fmtRp(totalBatas)) + '</div><div class="ff-kpi-sub">' + budgets.length + ' kategori aktif</div></article>' +
          '<article class="ff-kpi-card"><div class="ff-kpi-label">Sisa Budget</div><div class="ff-kpi-val ' + (sisaBudget < 0 ? 'ff-amt-expense' : 'ff-amt-income') + '">' + esc(fmtRp(sisaBudget)) + '</div><div class="ff-kpi-sub">' + overCount + ' kategori overbudget</div></article>' +
          '<article class="ff-kpi-card"><div class="ff-kpi-label">Rata-rata Harian</div><div class="ff-kpi-val">' + esc(fmtRp(avgDaily)) + '/hr</div><div class="ff-kpi-sub">Estimasi 30 hari</div></article>' +
        '</div>' +

        '<div class="lf-d-mid-grid">' +
          '<article class="ff-card">' +
            '<div class="ff-card-head"><div><h3 class="ff-card-title">Anggaran per Kategori (Gelas Koin)</h3><p class="ff-card-sub">Pink = aman • Amber = hampir penuh (≥85%) • Merah = meluap</p></div></div>' +
            '<div class="lf-jars-row">' + jarsHtml + '</div>' +
          '</article>' +

          '<article class="ff-card">' +
            '<div class="ff-card-head"><div><h3 class="ff-card-title">Prediksi &amp; Simulasi Hemat</h3><p class="ff-card-sub">Geser slider untuk melihat dampak langsung ke surplus</p></div><span class="lf-sk-pct-badge">Pangkas ' + ui.budgetCutPct + '%</span></div>' +
            '<div class="lf-daily-stats" style="grid-template-columns:1fr 1fr;margin-bottom:14px">' +
              '<div><span>Estimasi Keluar</span><strong>' + esc(fmtRp(estExp)) + '</strong></div>' +
              '<div><span>Estimasi Masuk</span><strong>' + esc(fmtRp(estInc)) + '</strong></div>' +
            '</div>' +
            '<label class="lf-slider-lbl">Simulasi pangkas pengeluaran: <strong>' + ui.budgetCutPct + '%</strong>' +
              '<input type="range" min="0" max="50" step="5" value="' + ui.budgetCutPct + '" class="lf-range-pink" id="lfBudgetCutSlider">' +
            '</label>' +
            '<div class="lf-daily-stats" style="margin-top:14px">' +
              '<div><span>Keluar Baru</span><strong>' + esc(fmtRpShort(newExp)) + '</strong></div>' +
              '<div><span>Potensi Hemat</span><strong class="ff-amt-income">+' + esc(fmtRpShort(cutVal)) + '</strong></div>' +
              '<div><span>Surplus Baru</span><strong class="ff-amt-income">' + esc(fmtRpShort(newSurplus)) + '</strong></div>' +
            '</div>' +
          '</article>' +
        '</div>' +
      '</div>';

    const slider = container.querySelector('#lfBudgetCutSlider');
    if (slider) {
      slider.addEventListener('change', function () {
        ui.budgetCutPct = Number(slider.value) || 0;
        renderBudgetV2(container);
      });
    }
  }

  /* =========================================================================
   * 5. PANDUAN (Grid 4 Pintasan Modul + Akordeon Semantik)
   * ========================================================================= */
  function renderGuideV2(containerArg) {
    const container = containerArg || document.getElementById('view-guide');
    if (!container) return;

    const shortcuts = [
      { view: 'dashboard', icon: '📊', title: 'Dashboard', desc: 'Ringkasan & aliran uang' },
      { view: 'history', icon: '🧾', title: 'Riwayat', desc: 'Filter & ekspor CSV' },
      { view: 'goals', icon: '🔋', title: 'Target', desc: 'Baterai 10 sel & simulasi' },
      { view: 'budget', icon: '🪙', title: 'Budgeting', desc: 'Gelas koin & hemat' }
    ];

    const faqs = [
      { badge: 'Dasar', cls: 'is-pink', q: '1. Mode Demo vs Mode Live (Google Apps Script)', a: 'Saat pertama dibuka, aplikasi berjalan di Mode Demo Lokal tanpa perlu login. Hubungkan ke Google Spreadsheet asli lewat menu Pengaturan menggunakan Web App URL & API Token.' },
      { badge: 'Penting', cls: 'is-warn', q: '2. Aturan Akuntansi Arus Kas & Anti-Double-Count', a: 'Transaksi Transfer dan Penyesuaian Saldo dikecualikan otomatis dari KPI Pemasukan/Pengeluaran. Tagihan Rutin (Pending) tidak dijumlahkan ganda ke Total Liabilitas.' },
      { badge: 'Rumus', cls: 'is-ok', q: '3. Skor Kesehatan, DTA, DSR & Rasio FF', a: 'DTA < 30% Hijau (sehat), 30–50% Kuning, >50% Merah. DSR ≤ 30% aman. Rasio Kebebasan Finansial = Income Pasif ÷ Basis Pengeluaran.' },
      { badge: 'Sinkron', cls: 'is-info', q: '4. Antrean Draft Offline & Proteksi Duplikat', a: 'Setiap transaksi baru memiliki id_batch unik untuk mencegah duplikasi saat dikirim ulang ketika koneksi kembali stabil.' },
      { badge: 'Teknis', cls: 'is-neutral', q: '5. Kolom Rumus & Struktur Spreadsheet V2.0', a: 'Input data dipisahkan ketat dari kolom rumus otomatis (F:G di Master_Akun, H:K di Portofolio_Investasi). Jalankan setupV2Sheets() sekali di Apps Script.' }
    ];

    container.innerHTML =
      '<div class="lf-dash">' +
        '<section class="ff-view-header">' +
          '<div><h2 class="ff-view-title">Panduan Penggunaan</h2><p class="ff-view-sub">Navigasi cepat &amp; dokumentasi Launa Finance Pro V2.0 dengan hierarki tipografi lega</p></div>' +
        '</section>' +

        '<article class="ff-card">' +
          '<h3 class="ff-card-title" style="margin-bottom:10px">Pintasan Modul</h3>' +
          '<div class="lf-m2-shortcuts">' + shortcuts.map(function (s) {
            return '<button type="button" class="lf-m2-sc-card" data-action="goto-view" data-view="' + s.view + '">' +
              '<span class="lf-m2-sc-ico">' + s.icon + '</span>' +
              '<div><strong>' + s.title + '</strong><div class="lf-sub">' + s.desc + '</div></div>' +
            '</button>';
          }).join('') + '</div>' +
        '</article>' +

        '<article class="ff-card">' +
          '<div class="lf-m2-faq-list">' + faqs.map(function (f, idx) {
            const isOpen = ui.openGuideIdx === idx;
            return '<div class="lf-m2-faq' + (isOpen ? ' is-open' : '') + '">' +
              '<button type="button" class="lf-m2-faq-head" data-m2-faq="' + idx + '">' +
                '<strong>' + esc(f.q) + '</strong>' +
                '<span class="lf-m2-chip ' + f.cls + '">' + f.badge + '</span>' +
              '</button>' +
              (isOpen ? '<div class="lf-m2-faq-body">' + esc(f.a) + '</div>' : '') +
            '</div>';
          }).join('') + '</div>' +
        '</article>' +
      '</div>';

    container.querySelectorAll('[data-m2-faq]').forEach(function (b) {
      b.addEventListener('click', function () {
        const idx = Number(b.getAttribute('data-m2-faq'));
        ui.openGuideIdx = ui.openGuideIdx === idx ? -1 : idx;
        renderGuideV2(container);
      });
    });
  }

  FF.renderAccounts = renderAccountsV2;
  FF.renderGoals = renderGoalsV2;
  FF.renderBills = renderBillsV2;
  FF.renderBudget = renderBudgetV2;
  FF.renderGuide = renderGuideV2;
})(window);
