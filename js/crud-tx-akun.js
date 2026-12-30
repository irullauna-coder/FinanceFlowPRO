/**
 * js/crud-tx-akun.js — Launa Finance Pro V2.0
 * Cakupan: data-action, form/modal lokal, dan CRUD khusus untuk
 * Transaksi, Transfer, dan Akun sesuai kontrak Code.gs (PascalCase):
 *   - CREATE_TX (biasa & is_transfer), UPDATE_TX, DELETE_TX
 *   - CREATE_ACCOUNT, UPDATE_ACCOUNT, DELETE_ACCOUNT, ADJUST_SALDO
 *
 * Catatan CSS: Seluruh gaya di #ff-crud-tx-akun-style di-scope ketat ke
 *              :is(#ff-crud-tx-akun-modal,#ff-crud-tx-akun-confirm) agar tidak
 *              bentrok dengan .ff-btn global sebelum konsolidasi css/styles.css (Tahap 3.6).
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});

  // =========================================================================
  // 1. HELPER LOKAL, REDAKSI TOKEN & AKSES AMAN KE window.FF
  // =========================================================================
  const SENSITIVE_KEY_RE = /^(token|api_?token|auth_?token|access_?token|refresh_?token|api_?key|x-?api-?key|secret|client_?secret|password|passwd|authorization)$/i;

  function redactTokenInText(text) {
    let s = typeof FF.redactSensitiveText === 'function'
      ? FF.redactSensitiveText(text)
      : String(text ?? '');
    const activeTok = String(getState().apiToken || '').trim();
    if (activeTok.length >= 4) s = s.split(activeTok).join('***');
    return s
      .replace(/([?&](?:token|api_?token|auth_?token|access_?token|refresh_?token|api_?key|secret|password|passwd)=)[^&#\s"'<>]+/gi, '$1***')
      .replace(/("(?:token|api_?token|auth_?token|access_?token|refresh_?token|api_?key|secret|password|passwd)"\s*:\s*")[^"]*"/gi, '$1***"')
      .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***');
  }

  function stripSensitiveKeys(input, seen = new WeakSet()) {
    if (typeof FF.stripSensitive === 'function' && seen.size === 0) {
      return FF.stripSensitive(input);
    }
    if (input === null || typeof input !== 'object') {
      return typeof input === 'string' ? redactTokenInText(input) : input;
    }
    if (seen.has(input)) return undefined;
    seen.add(input);
    if (Array.isArray(input)) return input.map((x) => stripSensitiveKeys(x, seen));
    const out = {};
    Object.keys(input).forEach((k) => {
      if (SENSITIVE_KEY_RE.test(k)) return;
      const v = input[k];
      if (typeof v === 'function' || v === undefined) return;
      out[k] = stripSensitiveKeys(v, seen);
    });
    return out;
  }

  const esc = (v) => (typeof FF.escapeHtml === 'function'
    ? FF.escapeHtml(v)
    : String(v ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c])));

  const fmtRp = (n) => (typeof FF.fmtRp === 'function' ? FF.fmtRp(n) : 'Rp ' + Number(n || 0).toLocaleString('id-ID'));

  const parseMoney = (v) => {
    if (typeof FF.parseMoneyInput === 'function') return FF.parseMoneyInput(v);
    const raw = String(v ?? '').trim().replace(/\b(?:rp|idr)\b\.?/gi, '').replace(/\s+/g, '');
    if (!raw) return 0;
    const isNeg = raw.startsWith('-');
    let s = raw.replace(/[^\d.,]/g, '');
    if (!s || !/\d/.test(s)) return 0;
    if (s.includes('.') && s.includes(',')) {
      s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (s.includes('.')) {
      if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
      else if ((s.match(/\./g) || []).length > 1) {
        const parts = s.split('.');
        s = parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];
      }
    } else if (s.includes(',')) {
      if (/^[1-9]\d{0,2}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
      else if ((s.match(/,/g) || []).length > 1) {
        const parts = s.split(',');
        s = parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];
      } else {
        s = s.replace(',', '.');
      }
    }
    const num = Number(s);
    if (!Number.isFinite(num) || num === 0) return 0;
    return isNeg ? -num : num;
  };

  const todayWita = () => (typeof FF.todayWita === 'function' ? FF.todayWita() : new Date().toISOString().slice(0, 10));

  const notify = (msg, type = 'info') => {
    const safeMsg = redactTokenInText(msg);
    if (typeof FF.toast === 'function') FF.toast(safeMsg, type);
    else console.log(`[FF:${type}]`, safeMsg);
  };

  const genBatchId = (prefix = 'BATCH') => (typeof FF.genBatchId === 'function'
    ? FF.genBatchId(prefix)
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`);

  const sameId = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();

  function getState() {
    return FF.state || global.appState || {};
  }

  function getCurrentMode() {
    return String(getState().mode || 'demo').toLowerCase() === 'live' ? 'live' : 'demo';
  }

  function getActiveMonth(scope = 'active') {
    if (typeof FF.getActiveMonth === 'function') {
      const m = FF.getActiveMonth(scope);
      if (/^\d{4}-\d{2}$/.test(String(m || ''))) return String(m);
    }
    const s = getState();
    const raw = s.bulan_aktif || s.active_month || s.activeMonth || s.bulanAktif || s.baseBulanAktif || '';
    return /^\d{4}-\d{2}$/.test(String(raw)) ? String(raw) : todayWita().slice(0, 7);
  }

  function isActiveRow(row) {
    if (typeof FF.isActiveRecord === 'function') return FF.isActiveRecord(row);
    if (!row || typeof row !== 'object') return false;
    const raw = row.Status === undefined || row.Status === null || row.Status === '' ? 'ACTIVE' : row.Status;
    return String(raw).trim().toUpperCase() === 'ACTIVE';
  }

  function getAccounts() {
    const s = getState();
    return (s.master_akun || s.accounts || s.akun || []).filter(isActiveRow);
  }

  function getCategories() {
    const s = getState();
    return (s.master_kategori || s.categories || s.kategori || []).filter(isActiveRow);
  }

  function getTransactions() {
    if (typeof FF.getAllUniqueTransactions === 'function') {
      return FF.getAllUniqueTransactions();
    }
    const s = getState();
    const sources = [
      s.log_transaksi_bulan_ini,
      s.riwayatData && s.riwayatData.items,
      s.laporanData && s.laporanData.items,
      s.log_transaksi_all,
      s.log_transaksi,
      s.transactions,
      s.tx
    ];
    const byId = Object.create(null);
    const deletedIds = Object.create(null);
    const noIdRows = [];
    sources.forEach((arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((row) => {
        if (!row || typeof row !== 'object') return;
        const id = String(row.ID_Transaksi ?? row.id_tx ?? row.id ?? '').trim();
        if (!id) {
          if (isActiveRow(row)) noIdRows.push(row);
          return;
        }
        if (!isActiveRow(row)) {
          deletedIds[id] = true;
          delete byId[id];
          return;
        }
        if (!deletedIds[id] && !byId[id]) byId[id] = row;
      });
    });
    return Object.keys(byId).map((k) => byId[k]).concat(noIdRows);
  }

  const accId = (a) => a?.ID_Akun ?? a?.id_akun ?? a?.id ?? '';
  const accName = (a) => a?.Nama_Akun ?? a?.nama_akun ?? a?.nama ?? a?.name ?? '';
  const accType = (a) => a?.Tipe ?? a?.tipe ?? a?.Jenis_Akun ?? a?.jenis_akun ?? 'Bank';
  const accSaldoAwal = (a) => Number(a?.Saldo_Awal ?? a?.saldo_awal ?? 0);
  const accSaldo = (a) => {
    const v = a?.Saldo_Saat_Ini ?? a?.saldo_saat_ini ?? a?.Saldo_Akhir ?? a?.saldo_akhir ?? a?.Saldo ?? a?.saldo;
    const n = Number((v !== '' && v != null) ? v : accSaldoAwal(a));
    return Number.isFinite(n) ? n : 0;
  };

  const catName = (c) => (typeof c === 'string' ? c : (c?.Nama_Kategori ?? c?.nama_kategori ?? c?.nama ?? c?.name ?? ''));
  const catType = (c) => (typeof c === 'string' ? '' : String(c?.Tipe ?? c?.tipe ?? c?.Jenis ?? c?.jenis ?? '').trim().toLowerCase());

  function findAccountById(id) {
    return getAccounts().find((a) => sameId(accId(a), id)) || null;
  }

  function findTxById(id) {
    const target = String(id ?? '').trim();
    if (!target) return null;
    if (typeof FF.findTxById === 'function') {
      const hit = FF.findTxById(target);
      if (hit) return hit;
    }
    return getTransactions().find((t) => sameId(t?.ID_Transaksi ?? t?.id_tx ?? t?.id ?? '', target)) || null;
  }

  function normalizeTxTipe(val) {
    const s = String(val || '').trim().toLowerCase();
    if (s === 'transfer' || s === 'mutasi' || s.startsWith('transfer')) return 'Transfer';
    if (s === 'income' || s === 'pemasukan' || s === 'masuk') return 'Income';
    return 'Expense';
  }

  function getTxTransferGroup(tx, fallbackGroup = '') {
    return String(fallbackGroup || tx?.Transfer_Group_ID || tx?.transfer_group_id || '').trim();
  }

  function isTransferRecord(tx, fallbackGroup = '') {
    if (!tx && !fallbackGroup) return false;
    if (getTxTransferGroup(tx, fallbackGroup)) return true;
    const kat = String(tx?.Kategori ?? tx?.kategori ?? '').trim().toLowerCase();
    const rawTipe = String(tx?.Tipe ?? tx?.tipe ?? tx?.Jenis ?? tx?.jenis ?? '').trim().toLowerCase();
    return kat === 'transfer' || rawTipe === 'transfer' || rawTipe === 'mutasi';
  }

  /**
   * Pertahankan sisi asli pasangan transfer di Log_Transaksi:
   * 'Income' (penerima) atau 'Expense' (pengirim), BUKAN 'Transfer'.
   */
  function resolveTransferSideTipe(tx) {
    const raw = String(tx?.Tipe ?? tx?.tipe ?? tx?.Jenis ?? tx?.jenis ?? '').trim().toLowerCase();
    if (raw === 'income' || raw === 'pemasukan' || raw === 'masuk') return 'Income';
    if (raw === 'expense' || raw === 'pengeluaran' || raw === 'keluar') return 'Expense';
    const note = String(tx?.Catatan ?? tx?.catatan ?? '').trim().toLowerCase();
    if (note.startsWith('from ')) return 'Income';
    return 'Expense';
  }

  // =========================================================================
  // 2. MODAL & KONFIRMASI LOKAL (SCOPED — BEBAS TABRAKAN .ff-btn GLOBAL)
  // =========================================================================
  const MODAL_ID = 'ff-crud-tx-akun-modal';
  const CONFIRM_ID = 'ff-crud-tx-akun-confirm';

  function ensureStyles() {
    if (document.getElementById('ff-crud-tx-akun-style')) return;
    const style = document.createElement('style');
    style.id = 'ff-crud-tx-akun-style';
    const S = ':is(#ff-crud-tx-akun-modal,#ff-crud-tx-akun-confirm)';
    style.textContent = `
${S}.ff-local-overlay{position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9990;backdrop-filter:blur(2px)}
#${CONFIRM_ID}.ff-local-overlay{z-index:9991}
${S} .ff-local-dialog{background:var(--surface,var(--card-bg,#fff));color:var(--text,var(--text-primary,#0f172a));width:100%;max-width:480px;max-height:90vh;overflow-y:auto;border-radius:14px;box-shadow:0 20px 45px rgba(15,23,42,.25);border:1px solid var(--border,#e2e8f0);display:flex;flex-direction:column}
${S} .ff-local-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--border,#e2e8f0)}
${S} .ff-local-head h3{margin:0;font-size:16px;font-weight:700}
${S} .ff-local-close{border:none;background:transparent;font-size:20px;line-height:1;cursor:pointer;color:var(--text-muted,#64748b);padding:4px 8px;border-radius:8px}
${S} .ff-local-close:hover{background:var(--surface-hover,#f1f5f9);color:var(--text,#0f172a)}
${S} .ff-local-body{padding:16px 18px;display:flex;flex-direction:column;gap:12px}
${S} .ff-local-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 18px;border-top:1px solid var(--border,#e2e8f0);background:var(--surface-alt,#f8fafc);border-radius:0 0 14px 14px;flex-wrap:wrap}
${S} .ff-field{display:flex;flex-direction:column;gap:4px}
${S} .ff-field label{font-size:12px;font-weight:600;color:var(--text-muted,#475569)}
${S} .ff-field input,${S} .ff-field select,${S} .ff-field textarea{width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid var(--border,#cbd5e1);border-radius:8px;font-size:14px;font-family:inherit;background:var(--input-bg,var(--surface,#fff));color:var(--text,#0f172a)}
${S} .ff-field input:focus,${S} .ff-field select:focus,${S} .ff-field textarea:focus{outline:none;border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.15)}
${S} .ff-field select:disabled,${S} .ff-field input:disabled{background:var(--surface-alt,#f1f5f9);color:var(--text-muted,#64748b);cursor:not-allowed}
${S} .ff-row-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
${S} .ff-btn{padding:8px 14px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid transparent}
${S} .ff-btn-primary{background:#2563eb;color:#fff}
${S} .ff-btn-primary:hover{background:#1d4ed8}
${S} .ff-btn-danger{background:#dc2626;color:#fff}
${S} .ff-btn-danger:hover{background:#b91c1c}
${S} .ff-btn-ghost{background:var(--surface,#fff);color:var(--text,#334155);border-color:var(--border,#cbd5e1)}
${S} .ff-btn-ghost:hover{background:var(--surface-hover,#f1f5f9)}
${S} .ff-btn[disabled]{opacity:.6;cursor:not-allowed}
${S} .ff-hint{font-size:12px;color:var(--text-muted,#64748b);margin:0;line-height:1.45}
${S} .ff-warn-box{background:#fffbeb;border:1px solid #fde68a;color:#92400e;padding:10px 12px;border-radius:8px;font-size:13px;line-height:1.45}
${S} .ff-info-box{background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af;padding:10px 12px;border-radius:8px;font-size:13px;line-height:1.45}
:is(html[data-theme="dark"],html.dark) ${S} .ff-local-dialog{background:#1e293b;color:#f1f5f9;border-color:#334155}
:is(html[data-theme="dark"],html.dark) ${S} .ff-local-head,:is(html[data-theme="dark"],html.dark) ${S} .ff-local-foot{border-color:#334155}
:is(html[data-theme="dark"],html.dark) ${S} .ff-local-foot{background:#0f172a}
:is(html[data-theme="dark"],html.dark) ${S} .ff-field label,:is(html[data-theme="dark"],html.dark) ${S} .ff-hint{color:#94a3b8}
:is(html[data-theme="dark"],html.dark) ${S} .ff-field input,:is(html[data-theme="dark"],html.dark) ${S} .ff-field select,:is(html[data-theme="dark"],html.dark) ${S} .ff-field textarea{background:#0f172a;color:#f1f5f9;border-color:#475569}
:is(html[data-theme="dark"],html.dark) ${S} .ff-field input:disabled,:is(html[data-theme="dark"],html.dark) ${S} .ff-field select:disabled{background:#1e293b;color:#64748b}
:is(html[data-theme="dark"],html.dark) ${S} .ff-btn-ghost{background:#1e293b;color:#e2e8f0;border-color:#475569}
:is(html[data-theme="dark"],html.dark) ${S} .ff-btn-ghost:hover,:is(html[data-theme="dark"],html.dark) ${S} .ff-local-close:hover{background:#334155;color:#f8fafc}
:is(html[data-theme="dark"],html.dark) ${S} .ff-warn-box{background:rgba(245,158,11,.15);border-color:rgba(245,158,11,.45);color:#fde68a}
:is(html[data-theme="dark"],html.dark) ${S} .ff-info-box{background:rgba(59,130,246,.16);border-color:rgba(59,130,246,.45);color:#bfdbfe}
@media (max-width:480px){${S} .ff-row-2{grid-template-columns:1fr}}`;
    document.head.appendChild(style);
  }

  function closeLocalModal(id = MODAL_ID, fromDismiss = false) {
    const el = document.getElementById(id);
    if (!el) return;
    const onDismiss = el.__ffDismiss;
    el.__ffDismiss = null;
    el.remove();
    if (fromDismiss && typeof onDismiss === 'function') {
      onDismiss();
    }
  }

  function bindEscapeKey() {
    if (global.__FF_CRUD_MODAL_ESC_BOUND__) return;
    global.__FF_CRUD_MODAL_ESC_BOUND__ = true;

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (document.getElementById(CONFIRM_ID)) {
        e.preventDefault();
        closeLocalModal(CONFIRM_ID, true);
      } else if (document.getElementById(MODAL_ID)) {
        e.preventDefault();
        closeLocalModal(MODAL_ID, true);
      }
    });
  }

  function openLocalModal({ id = MODAL_ID, title = '', bodyHtml = '', footerHtml = '', onMount, onDismiss }) {
    ensureStyles();
    bindEscapeKey();
    closeLocalModal(id, true);

    const overlay = document.createElement('div');
    overlay.id = id;
    overlay.className = 'ff-local-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.__ffDismiss = typeof onDismiss === 'function' ? onDismiss : null;
    overlay.innerHTML = `
      <div class="ff-local-dialog">
        <div class="ff-local-head">
          <h3>${esc(title)}</h3>
          <button type="button" class="ff-local-close" data-ff-local-close="${esc(id)}" aria-label="Tutup">&times;</button>
        </div>
        <div class="ff-local-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="ff-local-foot">${footerHtml}</div>` : ''}
      </div>
    `;

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || (e.target && e.target.closest && e.target.closest(`[data-ff-local-close="${id}"]`))) {
        closeLocalModal(id, true);
      }
    });

    document.body.appendChild(overlay);
    if (typeof onMount === 'function') onMount(overlay);
    return overlay;
  }

  function bindFormSubmit(ov, formSel, btnSel, handler) {
    const form = formSel ? ov.querySelector(formSel) : null;
    const btn = ov.querySelector(btnSel);
    const run = async () => {
      if ((btn && btn.disabled) || getState().isSubmitting) return;
      await handler(form, btn);
    };
    if (form) form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
    if (btn) btn.addEventListener('click', run);
  }

  function confirmLocal({ title = 'Konfirmasi', message = 'Lanjutkan tindakan ini?', confirmText = 'Ya, Lanjutkan', danger = false }) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        closeLocalModal(CONFIRM_ID, false);
        resolve(val);
      };

      openLocalModal({
        id: CONFIRM_ID,
        title,
        bodyHtml: `<p style="margin:0;font-size:14px;line-height:1.5">${esc(message)}</p>`,
        footerHtml: `
          <button type="button" class="ff-btn ff-btn-ghost" data-cf="no">Batal</button>
          <button type="button" class="ff-btn ${danger ? 'ff-btn-danger' : 'ff-btn-primary'}" data-cf="yes">${esc(confirmText)}</button>
        `,
        onDismiss: () => done(false),
        onMount: (ov) => {
          ov.querySelector('[data-cf="no"]').addEventListener('click', () => done(false));
          ov.querySelector('[data-cf="yes"]').addEventListener('click', () => done(true));
        }
      });
    });
  }

  function openWarningFallback({ action, payload, idBatch, response, onConfirm, onCancel }) {
    const msg = redactTokenInText(response?.message || response?.warning || 'Terdeteksi kemungkinan duplikasi atau peringatan data.');
    const detail = Array.isArray(response?.duplicates) && response.duplicates.length
      ? `Ditemukan ${response.duplicates.length} data serupa.`
      : '';
    let handled = false;
    const fireCancel = () => {
      if (handled) return;
      handled = true;
      if (typeof onCancel === 'function') onCancel(idBatch);
    };

    openLocalModal({
      id: CONFIRM_ID,
      title: response?.status === 'duplicate' ? 'Peringatan Duplikasi' : 'Peringatan Validasi',
      bodyHtml: `
        <div class="ff-warn-box">
          <strong>${esc(msg)}</strong>
          ${detail ? `<div style="margin-top:6px">${esc(detail)}</div>` : ''}
        </div>
        <div class="ff-field">
          <label for="ff-warn-noref">Perbaiki / kosongkan No_Ref (opsional)</label>
          <input id="ff-warn-noref" type="text" value="${esc(payload?.No_Ref ?? '')}" placeholder="Contoh: TRF-20260801-01" />
        </div>
        <p class="ff-hint">Jika data ini memang berbeda/valid, klik <strong>Tetap Simpan</strong>. Klik <strong>Batal</strong> untuk membatalkan draf ini.</p>
      `,
      footerHtml: `
        <button type="button" class="ff-btn ff-btn-ghost" data-ff-local-close="${CONFIRM_ID}">Batal</button>
        <button type="button" class="ff-btn ff-btn-primary" id="ff-warn-confirm-btn">Tetap Simpan</button>
      `,
      onDismiss: fireCancel,
      onMount: (ov) => {
        ov.querySelector('#ff-warn-confirm-btn').addEventListener('click', () => {
          if (handled) return;
          handled = true;
          const updatedPayload = stripSensitiveKeys(payload || {});
          const inp = ov.querySelector('#ff-warn-noref');
          if (inp) updatedPayload.No_Ref = inp.value.trim();
          closeLocalModal(CONFIRM_ID, false);
          if (typeof onConfirm === 'function') onConfirm(updatedPayload, idBatch, action);
        });
      }
    });
  }

  function triggerWarningHandler(opts) {
    const cleanOpts = { ...opts, payload: stripSensitiveKeys(opts.payload || {}) };
    if (typeof FF.openWarningModal === 'function') {
      FF.openWarningModal(cleanOpts);
      return;
    }
    if (typeof global.openWarningModal === 'function') {
      global.openWarningModal(cleanOpts);
      return;
    }
    openWarningFallback(cleanOpts);
  }

  // =========================================================================
  // 3. EKSEKUSI API + LOCK GLOBAL + DRAFT QUEUE + REFRESH CACHE & VIEW
  // =========================================================================
  async function afterMutationRefresh({ reloadTx = false, refreshReport = false } = {}) {
    const s = getState();
    try {
      if (typeof FF.loadInit === 'function') {
        await FF.loadInit(getActiveMonth('active'), {
          mode: getCurrentMode(),
          force: true
        });
      }
      if (reloadTx && typeof FF.loadTransactions === 'function') {
        const rf = s.riwayatFilter || {};
        const bulanQuery = rf.bulan
          ? (String(rf.bulan).toUpperCase() === 'ALL' ? 'ALL' : String(rf.bulan))
          : (String(rf.periode || 'CURRENT').toUpperCase() === 'ALL' ? 'ALL' : getActiveMonth('active'));
        const txRes = await FF.loadTransactions({
          bulan: bulanQuery,
          tipe: rf.tipe || 'ALL',
          q: rf.q || '',
          page: rf.page || 1,
          page_size: [10, 20, 50, 100, 200].includes(Number(rf.page_size)) ? Number(rf.page_size) : 50
        });
        if (txRes && txRes.status === 'ok' && txRes.data) {
          s.riwayatData = txRes.data;
        }
      }
      if (refreshReport && typeof FF.refreshReportCache === 'function') {
        await FF.refreshReportCache();
      }
      if (typeof FF.renderSidebar === 'function') {
        await FF.renderSidebar();
      }
      if (typeof FF.refreshCurrentView === 'function') {
        await FF.refreshCurrentView();
      }
    } catch (err) {
      console.warn('[FF:crud-tx-akun] Gagal refresh cache/view:', redactTokenInText(err?.message || err));
    } finally {
      if (typeof FF.updateDraftBanner === 'function') FF.updateDraftBanner();
    }
  }

  async function submitMutation(action, rawPayload, opts = {}) {
    const state = getState();
    if (state.isSubmitting) {
      notify('Sedang memproses permintaan sebelumnya...', 'info');
      return { status: 'busy' };
    }
    if (typeof FF.apiPost !== 'function') {
      notify('FF.apiPost belum tersedia di js/core.js', 'error');
      return { status: 'error', message: 'apiPost missing' };
    }

    const payload = stripSensitiveKeys(rawPayload || {});
    const idBatch = opts.id_batch || genBatchId(action);
    const confirmWarning = Boolean(opts.confirm_warning);
    const allowQueue = opts.allowQueue !== false;
    const removeOnCancel = opts.removeOnCancel !== false;
    state.isSubmitting = true;

    try {
      const res = await FF.apiPost(action, payload, {
        id_batch: idBatch,
        confirm_warning: confirmWarning,
        queueOnOffline: allowQueue,
        draftLabel: opts.draftLabel || action
      });

      const status = String(res?.status || '').toLowerCase();

      if (status === 'ok' || status === 'success') {
        if (typeof FF.removeDraft === 'function') FF.removeDraft(idBatch);
        if (typeof FF.updateDraftBanner === 'function') FF.updateDraftBanner();
        notify(redactTokenInText(res?.message || opts.successMessage || 'Data berhasil disimpan.'), 'success');
        if (typeof opts.onSuccess === 'function') await opts.onSuccess(res);
        if (opts.skipRefresh !== true) {
          await afterMutationRefresh({
            reloadTx: Boolean(opts.reloadTx),
            refreshReport: Boolean(opts.refreshReport)
          });
        }
        return res;
      }

      if (status === 'warning' || status === 'duplicate') {
        if (allowQueue && typeof FF.queueDraft === 'function') {
          FF.queueDraft({
            id_batch: idBatch,
            action,
            label: opts.draftLabel || action,
            payload,
            confirm_warning: false,
            status,
            message: redactTokenInText(res?.message || '')
          });
          if (typeof FF.updateDraftBanner === 'function') FF.updateDraftBanner();
        }
        // Lepas lock sebelum membuka warning modal agar klik "Tetap Simpan" tidak terblokir
        state.isSubmitting = false;
        triggerWarningHandler({
          action,
          payload,
          idBatch,
          response: res,
          onConfirm: (editedPayload, batchId, act) => {
            submitMutation(act, editedPayload, {
              ...opts,
              id_batch: batchId,
              confirm_warning: true
            });
          },
          onCancel: () => {
            if (allowQueue && removeOnCancel && typeof FF.removeDraft === 'function') {
              FF.removeDraft(idBatch);
              if (typeof FF.updateDraftBanner === 'function') FF.updateDraftBanner();
            }
            notify('Tindakan dibatalkan.', 'info');
          }
        });
        return res;
      }

      // Hindari toast ganda karena core.js sudah menampilkan toast untuk NETWORK_ERROR & UNAUTHORIZED
      const code = String(res?.code || '').toUpperCase();
      if (code !== 'NETWORK_ERROR' && code !== 'UNAUTHORIZED') {
        notify(redactTokenInText(res?.message || 'Gagal memproses permintaan.'), 'error');
      }
      return res;
    } catch (err) {
      const safeMsg = redactTokenInText(err?.message || 'Koneksi terputus — masuk antrean draf.');
      if (allowQueue && typeof FF.queueDraft === 'function') {
        FF.queueDraft({
          id_batch: idBatch,
          action,
          label: opts.draftLabel || action,
          payload,
          confirm_warning: confirmWarning,
          status: 'offline',
          message: safeMsg
        });
        if (typeof FF.updateDraftBanner === 'function') FF.updateDraftBanner();
        notify('Koneksi bermasalah. Perubahan disimpan ke antrean draf.', 'warning');
      } else {
        notify(safeMsg, 'error');
      }
      return { status: 'error', message: safeMsg };
    } finally {
      state.isSubmitting = false;
    }
  }

  // =========================================================================
  // 4. FORM BUILDER: TRANSAKSI & TRANSFER (CREATE_TX / UPDATE_TX)
  // =========================================================================
  function buildAccountOptions(selectedId = '') {
    const accounts = getAccounts();
    if (!accounts.length) return '<option value="">-- Belum ada akun --</option>';
    return ['<option value="">-- Pilih Akun --</option>']
      .concat(accounts.map((a) => {
        const id = String(accId(a));
        const sel = sameId(id, selectedId) ? ' selected' : '';
        return `<option value="${esc(id)}"${sel}>${esc(accName(a))} (${esc(fmtRp(accSaldo(a)))})</option>`;
      }))
      .join('');
  }

  function buildCategoryOptions(tipe, selectedCat = '') {
    const target = normalizeTxTipe(tipe).toLowerCase();
    const allCats = getCategories();
    const cats = allCats.filter((c) => {
      const t = catType(c);
      if (!t || target === 'transfer') return true;
      return t === target
        || (target === 'expense' && t === 'pengeluaran')
        || (target === 'income' && t === 'pemasukan');
    });
    const names = (cats.length ? cats : allCats).map(catName).filter(Boolean);
    const selTrim = String(selectedCat || '').trim();
    if (selTrim && !names.includes(selTrim)) names.unshift(selTrim);
    return ['<option value="">-- Pilih Kategori --</option>']
      .concat(names.map((nm) => {
        const sel = nm === selTrim ? ' selected' : '';
        return `<option value="${esc(nm)}"${sel}>${esc(nm)}</option>`;
      }))
      .join('');
  }

  function openTxModal({ mode = 'create', defaultTipe = 'Expense', prefillAkunAsal = '', transferGroup = '', tx = null } = {}) {
    const isEdit = mode === 'edit' && Boolean(tx);
    const idTx = isEdit ? (tx.ID_Transaksi ?? tx.id_tx ?? tx.id ?? '') : '';
    const transferGroupId = isEdit ? getTxTransferGroup(tx, transferGroup) : '';
    const isEditTransfer = isEdit && isTransferRecord(tx, transferGroupId);
    const origSideTipe = isEditTransfer ? resolveTransferSideTipe(tx) : '';
    const rawTipe = isEdit ? (tx.Tipe ?? tx.tipe ?? tx.Jenis ?? tx.jenis) : defaultTipe;
    const tipeInit = isEditTransfer ? 'Transfer' : normalizeTxTipe(rawTipe);
    const isCreateTransferInit = !isEdit && tipeInit === 'Transfer';

    const tanggalInit = isEdit ? String(tx.Tanggal ?? tx.tanggal ?? todayWita()).slice(0, 10) : todayWita();
    const nominalInit = isEdit ? Number(tx.Nominal ?? tx.nominal ?? 0) : '';
    const kategoriInit = isEditTransfer ? 'Transfer' : (isEdit ? (tx.Kategori ?? tx.kategori ?? '') : '');
    const akunSumberInit = isEdit
      ? (tx.ID_Akun ?? tx.ID_Akun_Asal ?? tx.id_akun ?? '')
      : prefillAkunAsal;
    const akunTujuanInit = isEdit ? (tx.ID_Akun_Tujuan ?? tx.id_akun_tujuan ?? '') : '';
    const catatanInit = isEdit ? (tx.Catatan ?? tx.catatan ?? tx.Deskripsi ?? '') : '';
    const noRefInit = isEdit ? (tx.No_Ref ?? tx.no_ref_bank ?? tx.No_Ref_Bank ?? '') : '';

    const title = isEdit
      ? (isEditTransfer ? 'Edit Transfer' : 'Edit Transaksi')
      : (isCreateTransferInit ? 'Transfer Antar Akun' : 'Tambah Transaksi Baru');

    const groupLabel = transferGroupId ? ` (${transferGroupId})` : '';
    const sideLabel = origSideTipe === 'Income' ? 'Income / Masuk' : 'Expense / Keluar';
    const tipeOptionsHtml = isEditTransfer
      ? `<option value="Transfer" selected>Transfer (${esc(sideLabel)})</option>`
      : `
          <option value="Expense"${tipeInit === 'Expense' ? ' selected' : ''}>Expense (Pengeluaran)</option>
          <option value="Income"${tipeInit === 'Income' ? ' selected' : ''}>Income (Pemasukan)</option>
          ${!isEdit ? `<option value="Transfer"${tipeInit === 'Transfer' ? ' selected' : ''}>Transfer</option>` : ''}
        `;

    const pillSwitcherHtml = isEditTransfer ? '' : `
      <div class="lf-tx-pills" role="tablist" aria-label="Pilih tipe transaksi">
        <button type="button" class="lf-tx-pill${tipeInit === 'Expense' ? ' is-active is-exp' : ''}" data-tx-pill="Expense">Pengeluaran</button>
        <button type="button" class="lf-tx-pill${tipeInit === 'Income' ? ' is-active is-inc' : ''}" data-tx-pill="Income">Pemasukan</button>
        ${!isEdit ? `<button type="button" class="lf-tx-pill${tipeInit === 'Transfer' ? ' is-active is-trf' : ''}" data-tx-pill="Transfer">Transfer</button>` : ''}
      </div>
    `;

    openLocalModal({
      title,
      bodyHtml: `
        <form id="ff-tx-form" style="display:flex;flex-direction:column;gap:12px">
          ${isEditTransfer ? `
            <div class="ff-info-box">
              Transaksi ini merupakan sisi <strong>${esc(sideLabel)}</strong> dari pasangan transfer${esc(groupLabel)}. Perubahan atau penghapusan akan disinkronkan dengan pasangan transfer oleh server.
            </div>
          ` : ''}
          ${pillSwitcherHtml}
          <select id="ff-tx-tipe" name="Tipe" required${isEditTransfer ? ' disabled' : ''} style="display:none">
            ${tipeOptionsHtml}
          </select>

          <div class="ff-row-2">
            <div class="ff-field">
              <label for="ff-tx-tanggal">Tanggal (WITA)</label>
              <input id="ff-tx-tanggal" name="Tanggal" type="date" value="${esc(tanggalInit)}" required />
            </div>
            <div class="ff-field">
              <label for="ff-tx-nominal">Nominal (Rp)</label>
              <input id="ff-tx-nominal" name="Nominal" type="text" inputmode="numeric" class="lf-tx-nominal-input" value="${esc(nominalInit)}" placeholder="150.000" required />
            </div>
          </div>

          <div class="ff-field" id="ff-wrap-kategori" style="${(isCreateTransferInit || isEditTransfer) ? 'display:none' : ''}">
            <label for="ff-tx-kategori">Kategori</label>
            <select id="ff-tx-kategori" name="Kategori">${isEditTransfer ? '<option value="Transfer" selected>Transfer</option>' : buildCategoryOptions(tipeInit, kategoriInit)}</select>
          </div>

          <div class="ff-field">
            <label for="ff-tx-akun-sumber" id="ff-lbl-akun-sumber">${isCreateTransferInit ? 'ID_Akun_Asal (Sumber)' : (isEditTransfer ? 'Akun (Sisi Transfer Ini)' : 'Akun')}</label>
            <select id="ff-tx-akun-sumber" name="ID_Akun" required>${buildAccountOptions(akunSumberInit)}</select>
          </div>

          <div class="ff-field" id="ff-wrap-akun-tujuan" style="${isCreateTransferInit ? '' : 'display:none'}">
            <label for="ff-tx-akun-tujuan">ID_Akun_Tujuan (Ke Akun)</label>
            <select id="ff-tx-akun-tujuan" name="ID_Akun_Tujuan">${buildAccountOptions(akunTujuanInit)}</select>
          </div>

          <div class="ff-field">
            <label for="ff-tx-noref">No_Ref (opsional)</label>
            <input id="ff-tx-noref" name="No_Ref" type="text" value="${esc(noRefInit)}" placeholder="Nomor struk / referensi" />
          </div>

          <div class="ff-field">
            <label for="ff-tx-catatan">Catatan</label>
            <textarea id="ff-tx-catatan" name="Catatan" rows="2" placeholder="Tulis deskripsi singkat...">${esc(catatanInit)}</textarea>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="ff-btn ff-btn-ghost" data-ff-local-close="${MODAL_ID}">Batal</button>
        <button type="button" class="ff-btn ff-btn-primary" id="ff-tx-submit-btn">${isEdit ? 'Simpan Perubahan' : 'Simpan Transaksi'}</button>
      `,
      onMount: (ov) => {
        const selTipe = ov.querySelector('#ff-tx-tipe');
        const wrapKat = ov.querySelector('#ff-wrap-kategori');
        const selKat = ov.querySelector('#ff-tx-kategori');
        const lblSumber = ov.querySelector('#ff-lbl-akun-sumber');
        const wrapTujuan = ov.querySelector('#ff-wrap-akun-tujuan');
        const selSumber = ov.querySelector('#ff-tx-akun-sumber');
        const selTujuan = ov.querySelector('#ff-tx-akun-tujuan');

        ov.querySelectorAll('[data-tx-pill]').forEach((pillBtn) => {
          pillBtn.addEventListener('click', () => {
            const val = pillBtn.getAttribute('data-tx-pill');
            if (!selTipe || selTipe.disabled) return;
            selTipe.value = val;
            ov.querySelectorAll('[data-tx-pill]').forEach((b) => {
              const bv = b.getAttribute('data-tx-pill');
              b.classList.toggle('is-active', bv === val);
              b.classList.toggle('is-exp', bv === val && val === 'Expense');
              b.classList.toggle('is-inc', bv === val && val === 'Income');
              b.classList.toggle('is-trf', bv === val && val === 'Transfer');
            });
            selTipe.dispatchEvent(new Event('change'));
          });
        });

        const syncTipeUI = (resetStale = false) => {
          if (isEditTransfer) {
            wrapTujuan.style.display = 'none';
            wrapKat.style.display = 'none';
            lblSumber.textContent = 'Akun (Sisi Transfer Ini)';
            return;
          }
          const isCreateTransfer = !isEdit && selTipe.value === 'Transfer';
          wrapTujuan.style.display = isCreateTransfer ? '' : 'none';
          wrapKat.style.display = isCreateTransfer ? 'none' : '';
          lblSumber.textContent = isCreateTransfer ? 'ID_Akun_Asal (Sumber)' : 'Akun';
          selKat.innerHTML = buildCategoryOptions(selTipe.value, resetStale ? '' : selKat.value);
          if (resetStale && !isCreateTransfer) selTujuan.value = '';
        };

        if (!isEditTransfer) {
          selTipe.addEventListener('change', () => syncTipeUI(true));
        }
        syncTipeUI(false);

        bindFormSubmit(ov, '#ff-tx-form', '#ff-tx-submit-btn', async (form, btnSubmit) => {
          const tipe = isEditTransfer ? 'Transfer' : selTipe.value;
          const isCreateTransfer = !isEdit && tipe === 'Transfer';
          const Tanggal = form.Tanggal.value.trim();
          const Nominal = parseMoney(form.Nominal.value);
          const idAkun = selSumber.value.trim();
          const idAkunTujuan = selTujuan.value.trim();
          const Kategori = isEditTransfer ? 'Transfer' : selKat.value.trim();
          const No_Ref = form.No_Ref.value.trim();
          const Catatan = form.Catatan.value.trim();

          if (!Tanggal) return notify('Tanggal wajib diisi.', 'warning');
          if (!(Nominal > 0)) return notify('Nominal harus lebih besar dari 0.', 'warning');
          if (!idAkun) return notify('Pilih akun sumber terlebih dahulu.', 'warning');

          let payload;
          if (isCreateTransfer) {
            if (!idAkunTujuan) return notify('Pilih akun tujuan untuk transfer.', 'warning');
            if (sameId(idAkunTujuan, idAkun)) return notify('Akun asal dan akun tujuan tidak boleh sama.', 'warning');
            payload = {
              is_transfer: true,
              Tanggal,
              ID_Akun_Asal: idAkun,
              ID_Akun_Tujuan: idAkunTujuan,
              Nominal,
              Catatan,
              No_Ref
            };
          } else if (isEditTransfer) {
            // Kirim Tipe asli sisi ('Income'/'Expense') serta ID_Akun_Asal/Tujuan agar backend tidak mengabaikan perubahan akun
            payload = {
              ID_Transaksi: idTx,
              Tanggal,
              Tipe: origSideTipe,
              Kategori: 'Transfer',
              ID_Akun: idAkun,
              Catatan,
              Nominal,
              No_Ref
            };
            if (origSideTipe === 'Expense') payload.ID_Akun_Asal = idAkun;
            else payload.ID_Akun_Tujuan = idAkun;
          } else {
            if (!Kategori) return notify('Pilih kategori transaksi.', 'warning');
            payload = isEdit
              ? { ID_Transaksi: idTx, Tanggal, Tipe: tipe, Kategori, ID_Akun: idAkun, Catatan, Nominal, No_Ref }
              : { Tanggal, Tipe: tipe, Kategori, ID_Akun: idAkun, Catatan, Nominal, No_Ref };
          }

          btnSubmit.disabled = true;
          try {
            // Modal hanya ditutup melalui onSuccess (status ok/success); tetap terbuka saat warning/duplicate/error
            await submitMutation(isEdit ? 'UPDATE_TX' : 'CREATE_TX', payload, {
              reloadTx: true,
              refreshReport: true,
              draftLabel: isCreateTransfer ? 'Transfer Antar Akun' : (isEditTransfer ? 'Edit Transfer' : `${tipe} ${Kategori}`),
              onSuccess: () => closeLocalModal(MODAL_ID, false),
              successMessage: isEdit
                ? (isEditTransfer ? 'Pasangan transfer diperbarui.' : 'Transaksi diperbarui.')
                : (isCreateTransfer ? 'Transfer berhasil dicatat.' : 'Transaksi ditambahkan.')
            });
          } finally {
            if (btnSubmit && btnSubmit.isConnected) btnSubmit.disabled = false;
          }
        });
      }
    });
  }

  async function handleDeleteTx(idTransaksi, transferGroup = '') {
    if (!idTransaksi) return notify('ID_Transaksi tidak ditemukan.', 'warning');

    const tx = findTxById(idTransaksi);
    const groupId = getTxTransferGroup(tx, transferGroup);
    const isTransferPair = isTransferRecord(tx, groupId);

    const ok = await confirmLocal({
      title: isTransferPair ? 'Hapus Pasangan Transfer' : 'Hapus Transaksi',
      message: isTransferPair
        ? `Transaksi ${idTransaksi} merupakan bagian dari pasangan transfer${groupId ? ` (${groupId})` : ''}. Menghapus transaksi ini akan menghapus kedua sisi pasangan transfer dan menyesuaikan saldo kedua akun secara otomatis oleh server. Lanjutkan?`
        : `Yakin ingin menghapus transaksi ${idTransaksi}? Saldo akun terkait akan disesuaikan otomatis oleh server.`,
      confirmText: isTransferPair ? 'Hapus Pasangan' : 'Hapus',
      danger: true
    });
    if (!ok) return;

    await submitMutation('DELETE_TX', { ID_Transaksi: idTransaksi }, {
      reloadTx: true,
      refreshReport: true,
      draftLabel: isTransferPair ? 'Hapus Transfer' : `Hapus Transaksi ${idTransaksi}`,
      successMessage: isTransferPair ? 'Pasangan transfer dihapus.' : 'Transaksi dihapus.'
    });
  }

  // =========================================================================
  // 5. FORM BUILDER: AKUN (CREATE_ACCOUNT / UPDATE_ACCOUNT / ADJUST_SALDO)
  // =========================================================================
  const ACCOUNT_TYPES = ['Bank', 'E-Wallet', 'Tunai', 'Kartu Kredit'];

  function openAccountModal({ mode = 'create', account = null } = {}) {
    const isEdit = mode === 'edit' && Boolean(account);
    const idAkun = isEdit ? accId(account) : '';
    const namaInit = isEdit ? accName(account) : '';
    const tipeInit = isEdit ? String(accType(account) || 'Bank') : 'Bank';
    const typeList = ACCOUNT_TYPES.includes(tipeInit) ? ACCOUNT_TYPES : [tipeInit, ...ACCOUNT_TYPES];
    const saldoAwalInit = isEdit ? accSaldoAwal(account) : 0;

    openLocalModal({
      title: isEdit ? 'Edit Akun' : 'Tambah Akun Baru',
      bodyHtml: `
        <form id="ff-acc-form" style="display:flex;flex-direction:column;gap:12px">
          <div class="ff-field">
            <label for="ff-acc-nama">Nama Akun</label>
            <input id="ff-acc-nama" name="Nama_Akun" type="text" value="${esc(namaInit)}" placeholder="Contoh: BRI, Bank Jago, Tunai" required />
          </div>
          <div class="ff-row-2">
            <div class="ff-field">
              <label for="ff-acc-tipe">Tipe</label>
              <select id="ff-acc-tipe" name="Tipe">
                ${typeList.map((t) =>
                  `<option value="${esc(t)}"${tipeInit === t ? ' selected' : ''}>${esc(t)}</option>`
                ).join('')}
              </select>
            </div>
            <div class="ff-field">
              <label for="ff-acc-saldo-awal">Saldo_Awal (Rp)</label>
              <input id="ff-acc-saldo-awal" name="Saldo_Awal" type="text" inputmode="numeric" value="${esc(saldoAwalInit)}" required />
            </div>
          </div>
          ${isEdit ? '<p class="ff-hint">Untuk penyesuaian selisih saldo aktual terhadap mutasi, gunakan tombol <strong>Sesuaikan Saldo</strong>.</p>' : ''}
        </form>
      `,
      footerHtml: `
        <button type="button" class="ff-btn ff-btn-ghost" data-ff-local-close="${MODAL_ID}">Batal</button>
        <button type="button" class="ff-btn ff-btn-primary" id="ff-acc-submit-btn">${isEdit ? 'Simpan Perubahan' : 'Buat Akun'}</button>
      `,
      onMount: (ov) => {
        bindFormSubmit(ov, '#ff-acc-form', '#ff-acc-submit-btn', async (form, btnSubmit) => {
          const Nama_Akun = form.Nama_Akun.value.trim();
          const Tipe = form.Tipe.value;
          const Saldo_Awal = parseMoney(form.Saldo_Awal.value);

          if (!Nama_Akun) return notify('Nama_Akun wajib diisi.', 'warning');

          const payload = isEdit
            ? { ID_Akun: idAkun, Nama_Akun, Tipe, Saldo_Awal }
            : { Nama_Akun, Tipe, Saldo_Awal };

          btnSubmit.disabled = true;
          try {
            await submitMutation(isEdit ? 'UPDATE_ACCOUNT' : 'CREATE_ACCOUNT', payload, {
              refreshReport: true,
              draftLabel: isEdit ? `Edit Akun ${Nama_Akun}` : `Akun Baru ${Nama_Akun}`,
              onSuccess: () => closeLocalModal(MODAL_ID, false),
              successMessage: isEdit ? 'Akun diperbarui.' : 'Akun baru berhasil dibuat.'
            });
          } finally {
            if (btnSubmit && btnSubmit.isConnected) btnSubmit.disabled = false;
          }
        });
      }
    });
  }

  function openAdjustSaldoModal(account) {
    if (!account) return notify('Data akun tidak ditemukan.', 'warning');
    const ID_Akun = accId(account);
    const nama = accName(account);
    const saldoTercatat = accSaldo(account);

    openLocalModal({
      title: `Sesuaikan Saldo — ${nama}`,
      bodyHtml: `
        <form id="ff-adjust-form" style="display:flex;flex-direction:column;gap:12px">
          <div class="ff-hint">Saldo tercatat saat ini: <strong>${esc(fmtRp(saldoTercatat))}</strong></div>
          <div class="ff-field">
            <label for="ff-adj-mode">Mode Penyesuaian</label>
            <select id="ff-adj-mode" name="Mode" required>
              <option value="TX">TX (Catat sebagai transaksi penyesuaian)</option>
              <option value="SALDO_AWAL">SALDO_AWAL (Ubah langsung Saldo_Awal)</option>
            </select>
          </div>
          <div class="ff-row-2">
            <div class="ff-field">
              <label for="ff-adj-arah">Arah Penyesuaian</label>
              <select id="ff-adj-arah" name="Arah" required>
                <option value="1">Tambah (+)</option>
                <option value="-1">Kurangi (-)</option>
              </select>
            </div>
            <div class="ff-field">
              <label for="ff-adj-nominal">Nominal (Rp)</label>
              <input id="ff-adj-nominal" name="Nominal" type="text" inputmode="numeric" value="" placeholder="Contoh: 50000" required />
            </div>
          </div>
          <div class="ff-field">
            <label for="ff-adj-tanggal">Tanggal (WITA)</label>
            <input id="ff-adj-tanggal" name="Tanggal" type="date" value="${esc(todayWita())}" required />
          </div>
          <div class="ff-field">
            <label for="ff-adj-catatan">Catatan</label>
            <input id="ff-adj-catatan" name="Catatan" type="text" placeholder="Contoh: Rekonsiliasi mutasi bank" />
          </div>
          <div id="ff-adj-preview" class="ff-hint">Perubahan: <strong>${esc(fmtRp(0))}</strong> &bull; Estimasi saldo akhir: <strong>${esc(fmtRp(saldoTercatat))}</strong></div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="ff-btn ff-btn-ghost" data-ff-local-close="${MODAL_ID}">Batal</button>
        <button type="button" class="ff-btn ff-btn-primary" id="ff-adj-submit-btn">Simpan Penyesuaian</button>
      `,
      onMount: (ov) => {
        const selArah = ov.querySelector('#ff-adj-arah');
        const inpNominal = ov.querySelector('#ff-adj-nominal');
        const selMode = ov.querySelector('#ff-adj-mode');
        const previewEl = ov.querySelector('#ff-adj-preview');

        const getSignedDelta = () => {
          const arah = Number(selArah.value) < 0 ? -1 : 1;
          const absNominal = Math.abs(parseMoney(inpNominal.value));
          return absNominal === 0 ? 0 : arah * absNominal;
        };

        const updatePreview = () => {
          const delta = getSignedDelta();
          const estimasi = saldoTercatat + delta;
          const sign = delta > 0 ? '+' : (delta < 0 ? '-' : '');
          const deltaLabel = delta === 0 ? fmtRp(0) : `${sign}${fmtRp(Math.abs(delta))}`;
          previewEl.innerHTML = `Perubahan: <strong>${esc(deltaLabel)}</strong> &bull; Estimasi saldo akhir: <strong>${esc(fmtRp(estimasi))}</strong>`;
        };

        selArah.addEventListener('change', updatePreview);
        inpNominal.addEventListener('input', updatePreview);

        bindFormSubmit(ov, '#ff-adjust-form', '#ff-adj-submit-btn', async (_form, btnSubmit) => {
          const Nominal_Delta = getSignedDelta();
          const Mode = selMode.value;
          const Tanggal = ov.querySelector('#ff-adj-tanggal').value.trim();
          const Catatan = ov.querySelector('#ff-adj-catatan').value.trim();

          if (!Tanggal) return notify('Tanggal wajib diisi.', 'warning');
          if (Nominal_Delta === 0) return notify('Nominal penyesuaian harus lebih besar dari 0.', 'warning');

          btnSubmit.disabled = true;
          try {
            await submitMutation('ADJUST_SALDO', {
              ID_Akun,
              Nominal_Delta,
              Mode,
              Catatan,
              Tanggal
            }, {
              reloadTx: Mode === 'TX',
              refreshReport: true,
              draftLabel: `Penyesuaian Saldo ${nama}`,
              onSuccess: () => closeLocalModal(MODAL_ID, false),
              successMessage: `Saldo ${nama} berhasil disesuaikan.`
            });
          } finally {
            if (btnSubmit && btnSubmit.isConnected) btnSubmit.disabled = false;
          }
        });
      }
    });
  }

  async function handleDeleteAccount(idAkun) {
    const acc = findAccountById(idAkun);
    const nama = acc ? accName(acc) : idAkun;
    const ok = await confirmLocal({
      title: 'Hapus Akun',
      message: `Yakin ingin menghapus akun "${nama}"? Tindakan ini tidak dapat dibatalkan.`,
      confirmText: 'Hapus Akun',
      danger: true
    });
    if (!ok) return;

    await submitMutation('DELETE_ACCOUNT', { ID_Akun: idAkun }, {
      refreshReport: true,
      draftLabel: `Hapus Akun ${nama}`,
      successMessage: `Akun ${nama} dihapus.`
    });
  }

  // =========================================================================
  // 6. DELEGASI 9 data-action (SESUAI TAHAP 3.2–3.3)
  // =========================================================================
  const HANDLED_ACTIONS = new Set([
    'new-tx',
    'new-transfer',
    'transfer-from-account',
    'edit-tx',
    'delete-tx',
    'new-account',
    'edit-account',
    'delete-account',
    'adjust-balance'
  ]);

  function bindDelegatedActions() {
    bindEscapeKey();
    if (global.__FF_CRUD_TX_AKUN_BOUND__) return;
    global.__FF_CRUD_TX_AKUN_BOUND__ = true;

    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;

      const action = btn.getAttribute('data-action');
      if (!HANDLED_ACTIONS.has(action)) return;

      e.preventDefault();
      const id = btn.getAttribute('data-id') || btn.dataset.id || '';
      const tipe = btn.getAttribute('data-tipe') || btn.getAttribute('data-jenis') || 'Expense';
      const transferGroup = btn.getAttribute('data-transfer-group') || btn.dataset.transferGroup || '';

      switch (action) {
        case 'new-tx':
          openTxModal({ mode: 'create', defaultTipe: tipe });
          break;
        case 'new-transfer':
          openTxModal({ mode: 'create', defaultTipe: 'Transfer' });
          break;
        case 'transfer-from-account':
          openTxModal({ mode: 'create', defaultTipe: 'Transfer', prefillAkunAsal: id });
          break;
        case 'edit-tx': {
          const tx = findTxById(id);
          if (!tx) return notify('Data transaksi tidak ditemukan di state.', 'warning');
          openTxModal({ mode: 'edit', tx, transferGroup });
          break;
        }
        case 'delete-tx':
          handleDeleteTx(id, transferGroup);
          break;
        case 'new-account':
          openAccountModal({ mode: 'create' });
          break;
        case 'edit-account': {
          const acc = findAccountById(id);
          if (!acc) return notify('Data akun tidak ditemukan di state.', 'warning');
          openAccountModal({ mode: 'edit', account: acc });
          break;
        }
        case 'adjust-balance': {
          const acc = findAccountById(id);
          if (!acc) return notify('Data akun tidak ditemukan di state.', 'warning');
          openAdjustSaldoModal(acc);
          break;
        }
        case 'delete-account':
          handleDeleteAccount(id);
          break;
      }
    });
  }

  FF.crudTxAkun = {
    openTxModal,
    openAccountModal,
    openAdjustSaldoModal,
    handleDeleteTx,
    handleDeleteAccount,
    submitMutation,
    getTransactions,
    findTxById,
    resolveTransferSideTipe
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindDelegatedActions);
  } else {
    bindDelegatedActions();
  }
})(window);
// === END OF js/crud-tx-akun.js ===