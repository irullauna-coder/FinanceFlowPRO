/**
 * js/crud-modules-settings.js — Launa Finance Pro V2.0
 * Tahap 3.5 (Synced with js/core.js & js/views-modules.js)
 *
 * 27 data-action (terpisah dari 9 aksi js/crud-tx-akun.js):
 *   Goals     : new-goal, edit-goal, delete-goal, goal-add, goal-withdraw
 *   Bills     : new-bill, edit-bill, delete-bill, pay-bill, toggle-bill-paid
 *   Invest    : new-invest, edit-invest, delete-invest, update-invest-price
 *   Budget    : new-budget, copy-budget-prev, edit-budget, delete-budget
 *   Settings  : sync-now, save-api-config, test-api-connection, switch-mode,
 *               save-app-settings, edit-setting, open-drafts, retry-drafts,
 *               reset-local-cache
 *
 * Catatan CSS : Seluruh gaya di #ff-crud-mod-style di-scope ketat ke
 *               :is(#ff-crud-mod-modal,#ff-crud-mod-confirm) agar tidak bentrok
 *               dengan .ff-btn global sebelum konsolidasi css/styles.css (Tahap 3.6).
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});
  const _coreApplyTheme = typeof FF.applyThemeMode === 'function' ? FF.applyThemeMode : null;

  // =========================================================================
  // 1. HELPER LOKAL, PARSING ANGKA, REDAKSI TOKEN & AKSES STATE
  // =========================================================================
  const esc = (v) => (typeof FF.escapeHtml === 'function'
    ? FF.escapeHtml(v)
    : String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const fmtRp = (n) => (typeof FF.fmtRp === 'function' ? FF.fmtRp(n) : 'Rp ' + Number(n || 0).toLocaleString('id-ID'));
  const todayWita = () => (typeof FF.todayWita === 'function' ? FF.todayWita() : new Date().toISOString().slice(0, 10));
  const notify = (msg, type = 'info') => {
    const safeMsg = redactTokenInText(msg);
    if (typeof FF.toast === 'function') return FF.toast(safeMsg, type);
    console.log(`[FF:${type}]`, safeMsg);
  };
  const genBatchId = (p = 'BATCH') => (typeof FF.genBatchId === 'function'
    ? FF.genBatchId(p)
    : `${p}-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`);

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
    const n = Number(s);
    if (!Number.isFinite(n) || n === 0) return 0;
    return isNeg ? -n : n;
  };

  function parseDecimalNumber(v) {
    let s = String(v ?? '').trim().replace(/\s+/g, '').replace(/[^\d.,-]/g, '');
    if (!s) return 0;
    const isNeg = s.startsWith('-');
    s = s.replace(/[^\d.,]/g, '');
    if (!s || !/\d/.test(s)) return 0;
    if (s.includes('.') && s.includes(',')) {
      s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    } else if (s.includes(',')) {
      if ((s.match(/,/g) || []).length > 1) {
        const parts = s.split(',');
        s = /^[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];
      } else {
        s = s.replace(',', '.');
      }
    } else if ((s.match(/\./g) || []).length > 1) {
      const parts = s.split('.');
      s = /^[1-9]\d{0,2}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];
    }
    const n = Number(s);
    if (!Number.isFinite(n) || n === 0) return 0;
    return isNeg ? -n : n;
  }

  const SENSITIVE_KEY_RE = /^(token|token_?api|api_?token|auth_?token|access_?token|refresh_?token|api_?key|x-?api-?key|api_?url|url_?api|secret|client_?secret|password|passwd|authorization)$/i;
  const SETTING_BLOCKED_KEY_RE = SENSITIVE_KEY_RE;
  const QUERY_BLOCKED_PARAM_RE = /^(token|token_?api|api_?token|auth_?token|access_?token|refresh_?token|api_?key|x-?api-?key|secret|client_?secret|password|passwd|action)$/i;
  const VALID_THEME_MODES = ['light', 'dark', 'auto'];
  const VALID_YM_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

  function redactTokenInText(text, extraSecret = '') {
    let s = typeof FF.redactSensitiveText === 'function'
      ? FF.redactSensitiveText(text)
      : String(text ?? '');
    const secret = String(extraSecret || '').trim();
    if (secret.length >= 4) s = s.split(secret).join('***');
    const activeTok = String(getState().apiToken || '').trim();
    if (activeTok.length >= 4) s = s.split(activeTok).join('***');
    return s
      .replace(/([?&](?:token|token_?api|api_?token|auth_?token|access_?token|refresh_?token|api_?key|secret|password|passwd)=)[^&#\s"'<>]+/gi, '$1***')
      .replace(/("(?:token|token_?api|api_?token|auth_?token|access_?token|refresh_?token|api_?key|secret|password|passwd)"\s*:\s*")[^"]*"/gi, '$1***"')
      .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***');
  }

  function stripSensitiveKeys(input, seen = new WeakSet()) {
    if (typeof FF.stripSensitive === 'function' && seen.size === 0) {
      const base = FF.stripSensitive(input);
      // Lapisan tambahan agar TOKEN_API / api_url dan baris array {Key, Value} ikut tersaring
      return stripSensitiveKeysInternal(base, new WeakSet());
    }
    return stripSensitiveKeysInternal(input, seen);
  }

  function stripSensitiveKeysInternal(input, seen) {
    if (input === null || typeof input !== 'object') {
      return typeof input === 'string' ? redactTokenInText(input) : input;
    }
    if (seen.has(input)) return undefined;
    seen.add(input);
    if (Array.isArray(input)) {
      const arr = [];
      for (let i = 0; i < input.length; i += 1) {
        const el = input[i];
        if (el && typeof el === 'object') {
          const kv = el.Key !== undefined ? el.Key : el.key;
          if (typeof kv === 'string' && SENSITIVE_KEY_RE.test(kv.trim())) continue;
        }
        arr.push(stripSensitiveKeysInternal(el, seen));
      }
      return arr;
    }
    const out = {};
    Object.keys(input).forEach((k) => {
      if (SENSITIVE_KEY_RE.test(k.trim())) return;
      const v = input[k];
      if (typeof v === 'function' || v === undefined) return;
      out[k] = stripSensitiveKeysInternal(v, seen);
    });
    return out;
  }

  const getState = () => FF.state || global.appState || {};
  const getSK = () => FF.STORAGE_KEYS || {};
  const sGet = (k, fb = '') => {
    if (!k) return fb;
    if (typeof FF.storageGet === 'function') { const v = FF.storageGet(k); return v == null ? fb : v; }
    try { const v = global.localStorage.getItem(k); return v === null ? fb : v; } catch (_) { return fb; }
  };
  const sSet = (k, v) => {
    if (!k) return;
    if (typeof FF.storageSet === 'function') return FF.storageSet(k, v);
    try { global.localStorage.setItem(k, String(v)); } catch (_) {}
  };
  const sRemove = (k) => {
    if (!k) return;
    if (typeof FF.storageRemove === 'function') return FF.storageRemove(k);
    try { global.localStorage.removeItem(k); } catch (_) {}
  };

  const getCurrentMode = () => {
    if (typeof FF.getMode === 'function') {
      const m = String(FF.getMode() || '').toLowerCase();
      if (m === 'live' || m === 'demo') return m;
    }
    return String(getState().mode || 'demo').toLowerCase() === 'live' ? 'live' : 'demo';
  };
  const setModeSafe = (mode) => {
    const normalized = String(mode || '').toLowerCase() === 'live' ? 'live' : 'demo';
    if (typeof FF.setMode === 'function') return FF.setMode(normalized);
    const s = getState();
    s.mode = normalized;
    s.isDemo = normalized === 'demo';
    return normalized;
  };

  const syncBadgesSafe = () => {
    if (typeof FF.updateDraftBanner === 'function') FF.updateDraftBanner();
    if (typeof FF.updateNavBadges === 'function') FF.updateNavBadges();
  };

  function getActiveMonth(scope = 'active') {
    if (typeof FF.getActiveMonth === 'function') {
      const m = FF.getActiveMonth(scope);
      if (/^\d{4}-\d{2}$/.test(String(m || ''))) return String(m);
    }
    const s = getState();
    const raw = scope === 'budget'
      ? (s.budget_month || s.budgetMonth || s.bulan_aktif || s.active_month || s.activeMonth || s.bulanAktif || s.baseBulanAktif || '')
      : (s.bulan_aktif || s.active_month || s.activeMonth || s.bulanAktif || s.baseBulanAktif || '');
    return /^\d{4}-\d{2}$/.test(String(raw)) ? String(raw) : todayWita().slice(0, 7);
  }

  function getPrevMonth(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '').trim());
    if (!m) return '';
    let y = Number(m[1]);
    let mo = Number(m[2]) - 1;
    if (mo < 1) { mo = 12; y -= 1; }
    return `${y}-${String(mo).padStart(2, '0')}`;
  }

  function normalizeGoalDeadline(rawVal) {
    const s = String(rawVal ?? '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
    const alt = /^(\d{2})\/(\d{4})$/.exec(s);
    if (alt && Number(alt[1]) >= 1 && Number(alt[1]) <= 12) {
      return `${alt[2]}-${alt[1]}`;
    }
    return '';
  }

  function normalizeBillDueDate(rawVal) {
    const s = String(rawVal ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return { value: s.slice(0, 10), convertedFromDay: false, origDay: null };
    if (/^\d{1,2}$/.test(s)) {
      const day = Number(s);
      if (day >= 1 && day <= 31) {
        const ym = getActiveMonth('active');
        const parts = ym.split('-').map(Number);
        const maxDay = new Date(parts[0], parts[1], 0).getDate();
        const clamped = Math.min(day, maxDay);
        return {
          value: `${parts[0]}-${String(parts[1]).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`,
          convertedFromDay: true,
          origDay: day
        };
      }
    }
    return { value: todayWita(), convertedFromDay: false, origDay: null };
  }

  // Koleksi & accessor sesuai kolom spreadsheet Launa Finance Pro V2.0 + filter soft-delete
  const isActiveRow = (r) => {
    if (typeof FF.isActiveRecord === 'function') return FF.isActiveRecord(r);
    if (!r || typeof r !== 'object') return false;
    const raw = r.Status === undefined || r.Status === null || r.Status === '' ? 'ACTIVE' : r.Status;
    return String(raw).trim().toUpperCase() === 'ACTIVE';
  };
  const getAccounts = () => (getState().master_akun || []).filter(isActiveRow);
  const getCategories = () => (getState().master_kategori || []).filter(isActiveRow);
  const getGoals = () => (getState().goals_tabungan || []).filter(isActiveRow);
  const getBills = () => (getState().tagihan_rutin || []).filter(isActiveRow);
  const getInvestments = () => (getState().portofolio_investasi || []).filter(isActiveRow);
  const getBudgets = () => (getState().budgeting_bulanan || []).filter(isActiveRow);

  const accId = (a) => a?.ID_Akun ?? '';
  const accName = (a) => a?.Nama_Akun ?? '';
  const accSaldo = (a) => {
    const v = a?.Saldo_Saat_Ini;
    const n = Number((v !== '' && v != null) ? v : (a?.Saldo_Awal ?? 0));
    return Number.isFinite(n) ? n : 0;
  };
  const catName = (c) => (typeof c === 'string' ? c : (c?.Nama_Kategori ?? ''));
  const catJenis = (c) => (typeof c === 'string' ? '' : String(c?.Jenis ?? '').toLowerCase());

  const goalId = (g) => g?.ID_Goal ?? '';
  const goalName = (g) => g?.Nama_Goal ?? '';
  const goalTarget = (g) => Number(g?.Nominal_Target ?? 0);
  const goalCurrent = (g) => Number(g?.Nominal_Terkumpul ?? 0);

  const billId = (b) => b?.ID_Tagihan ?? '';
  const billName = (b) => b?.Nama_Tagihan ?? '';
  const billNominal = (b) => Number(b?.Nominal ?? 0);
  const billStatus = (b) => {
    const raw = String(b?.Status_Bayar ?? '').trim().toLowerCase();
    return (raw === 'paid' || raw === 'lunas' || raw === 'sudah dibayar') ? 'Lunas' : 'Belum Lunas';
  };

  const invId = (i) => i?.ID_Aset ?? '';
  const invName = (i) => i?.Nama_Aset ?? '';
  const invUnit = (i) => Number(i?.Unit ?? 0);
  const invAvgPrice = (i) => Number(i?.Harga_Beli_Rata ?? 0);
  const invCurPrice = (i) => Number(i?.Harga_Sekarang ?? 0);

  const budId = (b) => b?.ID_Budget ?? '';
  const budBulan = (b) => String(b?.Bulan_YYYY_MM ?? getActiveMonth('budget')).slice(0, 7);
  const budKategori = (b) => b?.Nama_Kategori ?? '';
  const budLimit = (b) => Number(b?.Batas_Budget ?? 0);

  const sameId = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
  const findGoalById = (id) => getGoals().find((g) => sameId(goalId(g), id));
  const findBillById = (id) => getBills().find((b) => sameId(billId(b), id));
  const findInvestById = (id) => getInvestments().find((i) => sameId(invId(i), id));
  const findBudgetById = (id) => getBudgets().find((b) => sameId(budId(b), id));

  function getSettingsMap() {
    const raw = getState().pengaturan_app || {};
    if (Array.isArray(raw)) {
      const map = {};
      raw.forEach((r) => {
        const k = r && (r.Key !== undefined ? r.Key : r.key);
        if (k) map[String(k).trim()] = r.Value !== undefined ? r.Value : (r.value ?? '');
      });
      return map;
    }
    if (raw && typeof raw === 'object') {
      const map = {};
      Object.keys(raw).forEach((k) => {
        const ck = String(k).trim();
        if (ck) map[ck] = raw[k];
      });
      return map;
    }
    return {};
  }

  function findSettingValue(map, targetKey) {
    const want = String(targetKey || '').trim().toLowerCase();
    const keys = Object.keys(map || {});
    for (let i = 0; i < keys.length; i += 1) {
      if (keys[i].trim().toLowerCase() === want) return map[keys[i]];
    }
    return undefined;
  }

  function setLocalSetting(key, value) {
    const s = getState();
    const target = String(key ?? '').trim().toLowerCase();
    if (!target) return;
    if (Array.isArray(s.pengaturan_app)) {
      const row = s.pengaturan_app.find((r) => {
        const rk = r && (r.Key !== undefined ? r.Key : r.key);
        return String(rk ?? '').trim().toLowerCase() === target;
      });
      if (row) row.Value = value;
      else s.pengaturan_app.push({ Key: key, Value: value, Keterangan: '' });
    } else {
      s.pengaturan_app = s.pengaturan_app && typeof s.pengaturan_app === 'object' ? s.pengaturan_app : {};
      const existingKey = Object.keys(s.pengaturan_app).find((k) => k.trim().toLowerCase() === target);
      s.pengaturan_app[existingKey || key] = value;
    }
  }

  function normalizeSettingsPayload(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    if (raw.appSettings !== undefined) {
      return normalizeSettingsPayload(raw.appSettings);
    }
    if (raw.settings !== undefined && typeof raw.settings === 'object' && !Array.isArray(raw.settings)) {
      return normalizeSettingsPayload(raw.settings);
    }
    if (Array.isArray(raw)) {
      raw.forEach((row) => {
        if (!row || typeof row !== 'object') return;
        const k = String(row.Key !== undefined ? row.Key : (row.key ?? '')).trim();
        if (!k || SETTING_BLOCKED_KEY_RE.test(k)) return;
        const v = row.Value !== undefined ? row.Value : (row.value ?? '');
        out[k] = typeof v === 'string' ? redactTokenInText(v) : v;
      });
      return out;
    }
    Object.keys(raw).forEach((k) => {
      const cleanKey = String(k).trim();
      if (!cleanKey || SETTING_BLOCKED_KEY_RE.test(cleanKey)) return;
      const v = raw[k];
      if (v === undefined || typeof v === 'function' || (v && typeof v === 'object')) return;
      out[cleanKey] = typeof v === 'string' ? redactTokenInText(v) : v;
    });
    return out;
  }

  function buildAccountOptions(selectedId = '', allowEmpty = true) {
    const list = getAccounts();
    const head = allowEmpty ? '<option value="">-- Tidak dipilih --</option>' : '<option value="">-- Pilih Akun --</option>';
    const sel = String(selectedId ?? '').trim();
    let extra = '';
    if (sel && !list.some((a) => sameId(accId(a), sel))) {
      const allRaw = Array.isArray(getState().master_akun) ? getState().master_akun : [];
      const deletedMatch = allRaw.find((a) => sameId(accId(a), sel));
      const label = deletedMatch ? `${accName(deletedMatch)} (nonaktif)` : `${sel} (nonaktif)`;
      extra = `<option value="${esc(sel)}" selected>${esc(label)}</option>`;
    }
    if (!list.length && !extra) return '<option value="">-- Belum ada akun --</option>';
    return head + extra + list.map((a) => {
      const id = String(accId(a));
      return `<option value="${esc(id)}"${sameId(id, sel) ? ' selected' : ''}>${esc(accName(a))} (${esc(fmtRp(accSaldo(a)))})</option>`;
    }).join('');
  }

  function buildCategoryOptions(filterJenis = 'expense', selected = '') {
    const want = String(filterJenis || '').toLowerCase();
    const all = getCategories();
    const filtered = want ? all.filter((c) => !catJenis(c) || catJenis(c) === want) : all;
    const names = (filtered.length ? filtered : all).map(catName).filter(Boolean);
    if (selected && !names.includes(selected)) names.unshift(selected);
    return '<option value="">-- Pilih Kategori --</option>' + names.map((nm) =>
      `<option value="${esc(nm)}"${nm === String(selected) ? ' selected' : ''}>${esc(nm)}</option>`
    ).join('');
  }

  const actionSupportsNoRef = (action, payload) => {
    const a = String(action || '').toUpperCase();
    if (a === 'PAY_BILL' || a === 'CREATE_TX' || a === 'UPDATE_TX' || a === 'CREATE_TRANSFER') return true;
    if (a === 'ADJUST_GOAL') return String(payload?.Ikut_Mutasi_Akun || '').toUpperCase() === 'YES';
    return false;
  };

  const actionAffectsTx = (action, payload) => {
    const a = String(action || '').toUpperCase();
    if (['CREATE_TX', 'UPDATE_TX', 'DELETE_TX', 'CREATE_TRANSFER', 'DELETE_TRANSFER', 'ADJUST_SALDO', 'PAY_BILL', 'UNPAY_BILL'].includes(a)) {
      return true;
    }
    if (a === 'ADJUST_GOAL') return String(payload?.Ikut_Mutasi_Akun || '').toUpperCase() === 'YES';
    return false;
  };

  // =========================================================================
  // 2. MODAL & KONFIRMASI LOKAL (SCOPED — BEBAS TABRAKAN .ff-btn GLOBAL)
  // =========================================================================
  const MODAL_ID = 'ff-crud-mod-modal';
  const CONFIRM_ID = 'ff-crud-mod-confirm';

  function ensureStyles() {
    if (document.getElementById('ff-crud-mod-style')) return;
    const st = document.createElement('style');
    st.id = 'ff-crud-mod-style';
    const S = ':is(#ff-crud-mod-modal,#ff-crud-mod-confirm)';
    st.textContent = `
${S}.ff-local-overlay{position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9992;backdrop-filter:blur(2px)}
#${CONFIRM_ID}.ff-local-overlay{z-index:9993}
${S} .ff-local-dialog{background:var(--surface,var(--card-bg,#fff));color:var(--text,var(--text-primary,#0f172a));width:100%;max-width:500px;max-height:90vh;overflow-y:auto;border-radius:14px;box-shadow:0 20px 45px rgba(15,23,42,.28);border:1px solid var(--border,#e2e8f0);display:flex;flex-direction:column}
${S} .ff-local-dialog.ff-wide{max-width:640px}
${S} .ff-local-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--border,#e2e8f0)}
${S} .ff-local-head h3{margin:0;font-size:16px;font-weight:700}
${S} .ff-local-close{border:none;background:transparent;font-size:20px;line-height:1;cursor:pointer;color:var(--text-muted,#64748b);padding:4px 8px;border-radius:8px}
${S} .ff-local-close:hover{background:var(--surface-hover,#f1f5f9);color:var(--text,#0f172a)}
${S} .ff-local-body{padding:16px 18px;display:flex;flex-direction:column;gap:12px}
${S} .ff-local-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 18px;border-top:1px solid var(--border,#e2e8f0);background:var(--surface-alt,#f8fafc);border-radius:0 0 14px 14px;flex-wrap:wrap}
${S} .ff-field{display:flex;flex-direction:column;gap:4px}
${S} .ff-field label{font-size:12px;font-weight:600;color:var(--text-muted,#475569)}
${S} .ff-field input,${S} .ff-field select,${S} .ff-field textarea{width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid var(--border,#cbd5e1);border-radius:8px;font-size:14px;font-family:inherit;background:var(--input-bg,var(--surface,#fff));color:var(--text,#0f172a)}
${S} .ff-field input:focus,${S} .ff-field select:focus,${S} .ff-field textarea:focus{outline:none;border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.18)}
${S} .ff-field input:disabled,${S} .ff-field select:disabled{background:var(--surface-alt,#f1f5f9);color:var(--text-muted,#64748b);cursor:not-allowed}
${S} .ff-row-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
${S} .ff-check-row{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text,#334155);cursor:pointer}
${S} .ff-check-row input[type="checkbox"]{width:auto;margin:0}
${S} .ff-btn{padding:8px 14px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid transparent}
${S} .ff-btn-sm{padding:6px 10px;font-size:12px}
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
${S} .ff-draft-list{display:flex;flex-direction:column;gap:10px}
${S} .ff-draft-item{border:1px solid var(--border,#e2e8f0);border-radius:10px;padding:12px;background:var(--surface-alt,#f8fafc);display:flex;flex-direction:column;gap:8px}
${S} .ff-draft-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
${S} .ff-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:#e2e8f0;color:#334155}
${S} .ff-badge-warn{background:#fef3c7;color:#92400e}
${S} .ff-draft-pre{margin:0;padding:8px;background:#0f172a;color:#e2e8f0;border-radius:6px;font-size:11px;overflow-x:auto;max-height:120px}
${S} .ff-draft-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
:is(html[data-theme="dark"],html.dark) ${S} .ff-local-dialog{background:#1e293b;color:#f1f5f9;border-color:#334155}
:is(html[data-theme="dark"],html.dark) ${S} .ff-local-head,:is(html[data-theme="dark"],html.dark) ${S} .ff-local-foot{border-color:#334155}
:is(html[data-theme="dark"],html.dark) ${S} .ff-local-foot,:is(html[data-theme="dark"],html.dark) ${S} .ff-draft-item{background:#0f172a;border-color:#334155}
:is(html[data-theme="dark"],html.dark) ${S} .ff-field label,:is(html[data-theme="dark"],html.dark) ${S} .ff-hint{color:#94a3b8}
:is(html[data-theme="dark"],html.dark) ${S} .ff-field input,:is(html[data-theme="dark"],html.dark) ${S} .ff-field select,:is(html[data-theme="dark"],html.dark) ${S} .ff-field textarea{background:#0f172a;color:#f1f5f9;border-color:#475569}
:is(html[data-theme="dark"],html.dark) ${S} .ff-field input:disabled,:is(html[data-theme="dark"],html.dark) ${S} .ff-field select:disabled{background:#1e293b;color:#64748b}
:is(html[data-theme="dark"],html.dark) ${S} .ff-btn-ghost{background:#1e293b;color:#e2e8f0;border-color:#475569}
:is(html[data-theme="dark"],html.dark) ${S} .ff-btn-ghost:hover,:is(html[data-theme="dark"],html.dark) ${S} .ff-local-close:hover{background:#334155;color:#f8fafc}
:is(html[data-theme="dark"],html.dark) ${S} .ff-check-row{color:#cbd5e1}
:is(html[data-theme="dark"],html.dark) ${S} .ff-warn-box{background:rgba(245,158,11,.15);border-color:rgba(245,158,11,.45);color:#fde68a}
:is(html[data-theme="dark"],html.dark) ${S} .ff-info-box{background:rgba(59,130,246,.16);border-color:rgba(59,130,246,.45);color:#bfdbfe}
@media(max-width:480px){${S} .ff-row-2{grid-template-columns:1fr}}`;
    document.head.appendChild(st);
  }

  function closeLocalModal(id = MODAL_ID, fromDismiss = false) {
    const el = document.getElementById(id);
    if (!el) return;
    const fn = el.__ffDismiss;
    el.__ffDismiss = null;
    el.remove();
    if (fromDismiss && typeof fn === 'function') fn();
  }

  function bindEscapeKey() {
    if (global.__FF_CRUD_MOD_ESC_BOUND__) return;
    global.__FF_CRUD_MOD_ESC_BOUND__ = true;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (document.getElementById(CONFIRM_ID)) { e.preventDefault(); closeLocalModal(CONFIRM_ID, true); }
      else if (document.getElementById(MODAL_ID)) { e.preventDefault(); closeLocalModal(MODAL_ID, true); }
    });
  }

  function openLocalModal({ id = MODAL_ID, title = '', bodyHtml = '', footerHtml = '', wide = false, onMount, onDismiss }) {
    ensureStyles();
    bindEscapeKey();
    closeLocalModal(id, true);
    const ov = document.createElement('div');
    ov.id = id;
    ov.className = 'ff-local-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.__ffDismiss = typeof onDismiss === 'function' ? onDismiss : null;
    ov.innerHTML = `<div class="ff-local-dialog${wide ? ' ff-wide' : ''}">
      <div class="ff-local-head"><h3>${esc(title)}</h3><button type="button" class="ff-local-close" data-ff-mod-close="${esc(id)}" aria-label="Tutup">&times;</button></div>
      <div class="ff-local-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="ff-local-foot">${footerHtml}</div>` : ''}
    </div>`;
    ov.addEventListener('click', (e) => {
      if (e.target === ov || (e.target && e.target.closest && e.target.closest(`[data-ff-mod-close="${id}"]`))) {
        closeLocalModal(id, true);
      }
    });
    document.body.appendChild(ov);
    if (typeof onMount === 'function') onMount(ov);
    return ov;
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

  function confirmLocal({ title = 'Konfirmasi', message = '', bodyHtml = '', confirmText = 'Ya, Lanjutkan', danger = false }) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => { if (settled) return; settled = true; closeLocalModal(CONFIRM_ID, false); resolve(val); };
      openLocalModal({
        id: CONFIRM_ID,
        title,
        bodyHtml: bodyHtml || `<p style="margin:0;font-size:14px;line-height:1.5">${esc(message)}</p>`,
        footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-cf="no">Batal</button><button type="button" class="ff-btn ${danger ? 'ff-btn-danger' : 'ff-btn-primary'}" data-cf="yes">${esc(confirmText)}</button>`,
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
    const detail = Array.isArray(response?.duplicates) && response.duplicates.length ? `Ditemukan ${response.duplicates.length} data serupa.` : '';
    const hasNoRef = actionSupportsNoRef(action, payload);
    let handled = false;
    const fireCancel = () => { if (handled) return; handled = true; if (typeof onCancel === 'function') onCancel(idBatch); };

    openLocalModal({
      id: CONFIRM_ID,
      title: response?.status === 'duplicate' ? 'Peringatan Duplikasi' : 'Peringatan Validasi',
      bodyHtml: `<div class="ff-warn-box"><strong>${esc(msg)}</strong>${detail ? `<div style="margin-top:6px">${esc(detail)}</div>` : ''}</div>
        ${hasNoRef ? `<div class="ff-field"><label for="ff-mod-warn-noref">Perbaiki / kosongkan No_Ref (opsional)</label><input id="ff-mod-warn-noref" type="text" value="${esc(payload?.No_Ref ?? '')}" placeholder="Contoh: REF-20260801-01" /></div>` : ''}
        <p class="ff-hint">Klik <strong>Tetap Simpan</strong> jika data valid, atau <strong>Batal</strong> untuk membatalkan.</p>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${CONFIRM_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-mod-warn-confirm">Tetap Simpan</button>`,
      onDismiss: fireCancel,
      onMount: (ov) => {
        ov.querySelector('#ff-mod-warn-confirm').addEventListener('click', () => {
          if (handled) return;
          handled = true;
          const next = stripSensitiveKeys(payload || {});
          const inp = ov.querySelector('#ff-mod-warn-noref');
          if (inp) next.No_Ref = inp.value.trim();
          closeLocalModal(CONFIRM_ID, false);
          if (typeof onConfirm === 'function') onConfirm(next, idBatch, action);
        });
      }
    });
  }

  function triggerWarningHandler(opts) {
    const cleanOpts = { ...opts, payload: stripSensitiveKeys(opts.payload || {}) };
    if (typeof FF.openWarningModal === 'function') return FF.openWarningModal(cleanOpts);
    if (typeof global.openWarningModal === 'function') return global.openWarningModal(cleanOpts);
    openWarningFallback(cleanOpts);
  }

  // =========================================================================
  // 3. TEMA, REFRESH & SUBMIT MUTATION (ANTI DOUBLE-SUBMIT + onSuccess)
  // =========================================================================
  function applyThemeMode(rawMode) {
    if (_coreApplyTheme && _coreApplyTheme !== applyThemeMode) {
      return _coreApplyTheme(rawMode);
    }
    const lowered = String(rawMode || '').trim().toLowerCase();
    const mode = VALID_THEME_MODES.includes(lowered) ? lowered : 'auto';
    const resolved = mode === 'auto'
      ? (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : mode;
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-color-scheme', resolved);
    root.setAttribute('data-theme-mode', mode);
    root.classList.toggle('dark', resolved === 'dark');
    root.classList.toggle('light', resolved === 'light');
    const st = getState();
    st.themeMode = resolved;
    st.themePreference = mode;
    if (getSK().THEME_MODE) sSet(getSK().THEME_MODE, mode);
    return { mode, resolved };
  }

  async function afterMutationRefresh({
    mode = '',
    force = true,
    resetDemo = false,
    resetTxCache = false,
    reloadTx = false,
    refreshReport = false,
    syncAllMonths = false,
    renderSidebar = false,
    rethrow = false
  } = {}) {
    try {
      if (typeof FF.loadInit === 'function') {
        const initOpts = { force: Boolean(force) };
        if (mode === 'demo' || mode === 'live') initOpts.mode = mode;
        if (resetDemo) initOpts.resetDemo = true;
        if (resetTxCache) initOpts.resetTxCache = true;
        if (syncAllMonths) initOpts.syncAllMonths = true;
        await FF.loadInit(syncAllMonths ? '' : getActiveMonth('active'), initOpts);
      }
      if (reloadTx && typeof FF.loadTransactions === 'function') {
        await FF.loadTransactions({ bulan: getActiveMonth('active'), page: 1 });
      }
      if (refreshReport && typeof FF.refreshReportCache === 'function') await FF.refreshReportCache();
      if (renderSidebar && typeof FF.renderSidebar === 'function') await FF.renderSidebar();
      if (typeof FF.refreshCurrentView === 'function') await FF.refreshCurrentView();
    } catch (err) {
      console.warn('[FF:crud-modules-settings] Refresh gagal:', redactTokenInText(err?.message || err));
      if (rethrow) throw err;
    } finally {
      syncBadgesSafe();
    }
  }

  async function submitMutation(action, rawPayload, opts = {}) {
    if (getState().isSubmitting) {
      notify('Sedang memproses permintaan sebelumnya...', 'info');
      return { status: 'busy' };
    }
    if (typeof FF.apiPost !== 'function') {
      notify('FF.apiPost belum tersedia di js/core.js', 'error');
      return { status: 'error', message: 'apiPost missing' };
    }

    const payload = stripSensitiveKeys(rawPayload || {});
    const idBatch = opts.id_batch || genBatchId(action);
    const allowQueue = opts.allowQueue !== false;
    const removeOnCancel = opts.removeOnCancel !== false;
    const state = getState();
    state.isSubmitting = true;

    try {
      const res = await FF.apiPost(action, payload, {
        id_batch: idBatch,
        confirm_warning: Boolean(opts.confirm_warning),
        queueOnOffline: allowQueue,
        draftLabel: opts.draftLabel || action
      });
      const status = String(res?.status || '').toLowerCase();

      if (status === 'ok' || status === 'success') {
        if (typeof FF.removeDraft === 'function') FF.removeDraft(idBatch);
        syncBadgesSafe();
        notify(redactTokenInText(res?.message || opts.successMessage || 'Data berhasil disimpan.'), 'success');
        if (typeof opts.onSuccess === 'function') await opts.onSuccess(res);
        if (opts.skipRefresh !== true) {
          await afterMutationRefresh({
            mode: getCurrentMode(),
            force: true,
            reloadTx: Boolean(opts.reloadTx),
            refreshReport: Boolean(opts.refreshReport),
            syncAllMonths: Boolean(opts.syncAllMonths),
            renderSidebar: Boolean(opts.renderSidebar)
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
          syncBadgesSafe();
        }
        // Lepas lock sebelum membuka warning modal agar klik "Tetap Simpan" tidak terblokir
        state.isSubmitting = false;
        triggerWarningHandler({
          action,
          payload,
          idBatch,
          response: res,
          onConfirm: (edited, bId, act) => submitMutation(act, edited, { ...opts, id_batch: bId, confirm_warning: true }),
          onCancel: () => {
            if (allowQueue && removeOnCancel && typeof FF.removeDraft === 'function') {
              FF.removeDraft(idBatch);
              syncBadgesSafe();
            }
            if (typeof opts.onCancelWarning === 'function') opts.onCancelWarning(idBatch);
            notify('Tindakan dibatalkan.', 'info');
          }
        });
        return res;
      }

      // Hindari duplikasi toast karena core.js sudah menampilkan toast untuk NETWORK_ERROR & UNAUTHORIZED
      const code = String(res?.code || '').toUpperCase();
      if (code !== 'NETWORK_ERROR' && code !== 'UNAUTHORIZED') {
        notify(redactTokenInText(res?.message || 'Gagal memproses permintaan.'), 'error');
      }
      return res;
    } catch (err) {
      const safeMsg = redactTokenInText(err?.message || 'Koneksi terputus.');
      if (allowQueue && typeof FF.queueDraft === 'function') {
        FF.queueDraft({
          id_batch: idBatch,
          action,
          label: opts.draftLabel || action,
          payload,
          confirm_warning: Boolean(opts.confirm_warning),
          status: 'offline',
          message: safeMsg
        });
        syncBadgesSafe();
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
  // 4. TARGET TABUNGAN (Goals_Tabungan & Log_Mutasi_Goal)
  // =========================================================================
  function openGoalModal({ mode = 'create', goal = null } = {}) {
    const isEdit = mode === 'edit' && Boolean(goal);
    const id = isEdit ? goalId(goal) : '';
    const tenggatInit = isEdit ? normalizeGoalDeadline(goal.Tenggat_Bulan_Tahun) : '';

    openLocalModal({
      title: isEdit ? 'Edit Target Tabungan' : 'Tambah Target Tabungan',
      bodyHtml: `<form id="ff-goal-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-field"><label for="ff-goal-nama">Nama Goal</label><input id="ff-goal-nama" name="Nama_Goal" type="text" value="${esc(isEdit ? goalName(goal) : '')}" placeholder="Contoh: Dana Darurat, Trip Jatim" required /></div>
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-goal-target">Nominal Target (Rp)</label><input id="ff-goal-target" name="Nominal_Target" type="text" inputmode="numeric" value="${esc(isEdit ? goalTarget(goal) : '')}" placeholder="10000000" required /></div>
          <div class="ff-field"><label for="ff-goal-awal">${isEdit ? 'Terkumpul Saat Ini (rumus)' : 'Saldo Awal Target (Rp)'}</label><input id="ff-goal-awal" name="Nominal_Awal" type="text" inputmode="numeric" value="${esc(isEdit ? goalCurrent(goal) : 0)}" ${isEdit ? 'disabled' : ''} /></div>
        </div>
        ${isEdit ? '<p class="ff-hint">Nominal terkumpul dihitung otomatis dari Log_Mutasi_Goal. Gunakan tombol <strong>Tambah / Tarik</strong> untuk mengubah saldo target.</p>' : ''}
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-goal-akun">Akun Terkait (opsional)</label><select id="ff-goal-akun" name="ID_Akun_Terkait">${buildAccountOptions(isEdit ? (goal.ID_Akun_Terkait ?? '') : '', true)}</select></div>
          <div class="ff-field"><label for="ff-goal-tenggat">Tenggat (Bulan-Tahun)</label><input id="ff-goal-tenggat" name="Tenggat_Bulan_Tahun" type="month" value="${esc(tenggatInit)}" /></div>
        </div>
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-goal-submit">${isEdit ? 'Simpan Perubahan' : 'Buat Target'}</button>`,
      onMount: (ov) => bindFormSubmit(ov, '#ff-goal-form', '#ff-goal-submit', async (form, btn) => {
        const Nama_Goal = form.Nama_Goal.value.trim();
        const Nominal_Target = parseMoney(form.Nominal_Target.value);
        const Nominal_Awal = isEdit ? 0 : parseMoney(form.Nominal_Awal.value);
        const ID_Akun_Terkait = form.ID_Akun_Terkait.value.trim();
        const Tenggat_Bulan_Tahun = form.Tenggat_Bulan_Tahun.value.trim();

        if (!Nama_Goal) return notify('Nama Goal wajib diisi.', 'warning');
        if (!(Nominal_Target > 0)) return notify('Nominal Target harus lebih besar dari 0.', 'warning');
        if (!isEdit && Nominal_Awal < 0) return notify('Saldo awal tidak boleh negatif.', 'warning');

        const payload = isEdit
          ? { ID_Goal: id, Nama_Goal, Nominal_Target, Tenggat_Bulan_Tahun, ID_Akun_Terkait }
          : { Nama_Goal, Nominal_Target, Tenggat_Bulan_Tahun, ID_Akun_Terkait, Nominal_Awal };

        btn.disabled = true;
        try {
          await submitMutation(isEdit ? 'UPDATE_GOAL' : 'CREATE_GOAL', payload, {
            onSuccess: () => closeLocalModal(MODAL_ID, false),
            successMessage: isEdit ? 'Target tabungan diperbarui.' : 'Target tabungan baru dibuat.'
          });
        } finally { if (btn.isConnected) btn.disabled = false; }
      })
    });
  }

  function openGoalAdjustModal(goal, arah = 'ADD') {
    if (!goal) return notify('Data target tabungan tidak ditemukan.', 'warning');
    const isWithdraw = String(arah).toUpperCase() === 'WITHDRAW';
    const id = goalId(goal);
    const nama = goalName(goal);
    const terkumpul = goalCurrent(goal);
    const target = goalTarget(goal);
    const akunDefault = goal.ID_Akun_Terkait ?? '';

    openLocalModal({
      title: `${isWithdraw ? 'Tarik Dana Target' : 'Tambah Dana Target'} — ${nama}`,
      bodyHtml: `<form id="ff-gadj-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-info-box">Terkumpul: <strong>${esc(fmtRp(terkumpul))}</strong> / ${esc(fmtRp(target))}</div>
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-gadj-nom">Nominal (Rp)</label><input id="ff-gadj-nom" name="Nominal" type="text" inputmode="numeric" placeholder="500000" required /></div>
          <div class="ff-field"><label for="ff-gadj-tgl">Tanggal (WITA)</label><input id="ff-gadj-tgl" name="Tanggal" type="date" value="${esc(todayWita())}" required /></div>
        </div>
        <label class="ff-check-row"><input id="ff-gadj-ikut" type="checkbox" ${akunDefault ? 'checked' : ''} /><span>Ikut mutasi saldo akun &amp; catat ke Log_Transaksi</span></label>
        <div id="ff-gadj-tx-wrap" style="display:${akunDefault ? 'flex' : 'none'};flex-direction:column;gap:12px">
          <div class="ff-field"><label for="ff-gadj-akun">${isWithdraw ? 'Ke Akun Tujuan' : 'Dari Akun Sumber'}</label><select id="ff-gadj-akun" name="ID_Akun">${buildAccountOptions(akunDefault, false)}</select></div>
          <div class="ff-field"><label for="ff-gadj-noref">No_Ref (opsional)</label><input id="ff-gadj-noref" name="No_Ref" type="text" placeholder="Referensi bank untuk cek duplikasi" /></div>
        </div>
        <div class="ff-field"><label for="ff-gadj-cat">Catatan</label><input id="ff-gadj-cat" name="Catatan" type="text" value="${esc(`${isWithdraw ? 'Tarik' : 'Setor'} ${nama}`)}" /></div>
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ${isWithdraw ? 'ff-btn-danger' : 'ff-btn-primary'}" id="ff-gadj-submit">${isWithdraw ? 'Tarik Dana' : 'Tambah Dana'}</button>`,
      onMount: (ov) => {
        const chk = ov.querySelector('#ff-gadj-ikut');
        const wrap = ov.querySelector('#ff-gadj-tx-wrap');
        const sync = () => { wrap.style.display = chk.checked ? 'flex' : 'none'; };
        chk.addEventListener('change', sync);
        sync();

        bindFormSubmit(ov, '#ff-gadj-form', '#ff-gadj-submit', async (form, btn) => {
          const Nominal = Math.abs(parseMoney(form.Nominal.value));
          const Tanggal = form.Tanggal.value.trim();
          const Ikut_Mutasi_Akun = chk.checked ? 'YES' : 'NO';
          const ID_Akun = chk.checked ? form.ID_Akun.value.trim() : '';
          const No_Ref = chk.checked ? form.No_Ref.value.trim() : '';
          const Catatan = form.Catatan.value.trim();

          if (!(Nominal > 0)) return notify('Nominal harus lebih besar dari 0.', 'warning');
          if (isWithdraw && Nominal > terkumpul) return notify(`Nominal melebihi terkumpul (${fmtRp(terkumpul)}).`, 'warning');
          if (!Tanggal) return notify('Tanggal wajib diisi.', 'warning');
          if (Ikut_Mutasi_Akun === 'YES' && !ID_Akun) return notify('Pilih akun untuk mutasi saldo.', 'warning');

          btn.disabled = true;
          try {
            await submitMutation('ADJUST_GOAL', {
              ID_Goal: id, Arah: isWithdraw ? 'WITHDRAW' : 'ADD', Nominal, Tanggal,
              Ikut_Mutasi_Akun, ID_Akun, Catatan, No_Ref
            }, {
              reloadTx: Ikut_Mutasi_Akun === 'YES',
              refreshReport: Ikut_Mutasi_Akun === 'YES',
              onSuccess: () => closeLocalModal(MODAL_ID, false),
              successMessage: isWithdraw ? 'Penarikan target dicatat.' : 'Setoran target dicatat.'
            });
          } finally { if (btn.isConnected) btn.disabled = false; }
        });
      }
    });
  }

  async function handleDeleteGoal(id) {
    if (!id) return notify('ID_Goal tidak ditemukan.', 'warning');
    const g = findGoalById(id);
    const label = g ? goalName(g) : id;
    if (!(await confirmLocal({ title: 'Hapus Target Tabungan', message: `Yakin ingin menghapus target "${label}"?`, confirmText: 'Hapus Target', danger: true }))) return;
    await submitMutation('DELETE_GOAL', { ID_Goal: id }, { successMessage: `Target "${label}" dihapus.` });
  }

  // =========================================================================
  // 5. TAGIHAN RUTIN (Tagihan_Rutin)
  // =========================================================================
  const BILL_JENIS = ['Rutin', 'CC_PayLater'];
  const BILL_FREQS = ['Monthly', 'Weekly', 'Yearly', 'One-Time'];

  function openBillModal({ mode = 'create', bill = null } = {}) {
    const isEdit = mode === 'edit' && Boolean(bill);
    const id = isEdit ? billId(bill) : '';
    const jenisInit = isEdit ? String(bill.Jenis ?? 'Rutin') : 'Rutin';
    const jenisList = BILL_JENIS.includes(jenisInit) ? BILL_JENIS : [jenisInit, ...BILL_JENIS];
    const freqInit = isEdit ? String(bill.Frekuensi ?? 'Monthly') : 'Monthly';
    const freqList = BILL_FREQS.includes(freqInit) ? BILL_FREQS : [freqInit, ...BILL_FREQS];
    const dueInfo = isEdit ? normalizeBillDueDate(bill.Tgl_Jatuh_Tempo) : { value: todayWita(), convertedFromDay: false, origDay: null };

    openLocalModal({
      title: isEdit ? 'Edit Tagihan Rutin' : 'Tambah Tagihan Rutin',
      bodyHtml: `<form id="ff-bill-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-field"><label for="ff-bill-nama">Nama Tagihan</label><input id="ff-bill-nama" name="Nama_Tagihan" type="text" value="${esc(isEdit ? billName(bill) : '')}" placeholder="Contoh: Listrik & Air, Kartu Kredit" required /></div>
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-bill-jenis">Jenis</label><select id="ff-bill-jenis" name="Jenis">${jenisList.map((j) => `<option value="${esc(j)}"${jenisInit === j ? ' selected' : ''}>${esc(j)}</option>`).join('')}</select></div>
          <div class="ff-field"><label for="ff-bill-nom">Nominal (Rp)</label><input id="ff-bill-nom" name="Nominal" type="text" inputmode="numeric" value="${esc(isEdit ? billNominal(bill) : '')}" required /></div>
        </div>
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-bill-due">Tgl Jatuh Tempo</label><input id="ff-bill-due" name="Tgl_Jatuh_Tempo" type="date" value="${esc(dueInfo.value)}" required /></div>
          <div class="ff-field"><label for="ff-bill-freq">Frekuensi</label><select id="ff-bill-freq" name="Frekuensi">${freqList.map((f) => `<option value="${esc(f)}"${freqInit === f ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></div>
        </div>
        ${dueInfo.convertedFromDay ? `<p class="ff-hint">Tgl jatuh tempo semula tersimpan sebagai hari ke-${esc(dueInfo.origDay)} tiap bulan dan dipetakan ke periode aktif (${esc(dueInfo.value)}).</p>` : ''}
        <div class="ff-field"><label for="ff-bill-akun">Akun Default</label><select id="ff-bill-akun" name="ID_Akun_Default">${buildAccountOptions(isEdit ? (bill.ID_Akun_Default ?? '') : '', true)}</select></div>
        ${isEdit ? `<p class="ff-hint">Status Bayar saat ini: <strong>${esc(bill.Status_Bayar ?? 'Pending')}</strong>. Gunakan tombol Bayar / Tandai Belum Bayar untuk mengubah status pembayaran.</p>` : ''}
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-bill-submit">${isEdit ? 'Simpan Perubahan' : 'Simpan Tagihan'}</button>`,
      onMount: (ov) => bindFormSubmit(ov, '#ff-bill-form', '#ff-bill-submit', async (form, btn) => {
        const Nama_Tagihan = form.Nama_Tagihan.value.trim();
        const Jenis = form.Jenis.value;
        const Nominal = parseMoney(form.Nominal.value);
        const Tgl_Jatuh_Tempo = form.Tgl_Jatuh_Tempo.value.trim();
        const Frekuensi = form.Frekuensi.value;
        const ID_Akun_Default = form.ID_Akun_Default.value.trim();

        if (!Nama_Tagihan) return notify('Nama Tagihan wajib diisi.', 'warning');
        if (!(Nominal > 0)) return notify('Nominal harus lebih besar dari 0.', 'warning');
        if (!Tgl_Jatuh_Tempo) return notify('Tgl Jatuh Tempo wajib diisi.', 'warning');

        const payload = isEdit
          ? { ID_Tagihan: id, Nama_Tagihan, Jenis, Nominal, Tgl_Jatuh_Tempo, Frekuensi, ID_Akun_Default }
          : { Nama_Tagihan, Jenis, Nominal, Tgl_Jatuh_Tempo, Frekuensi, ID_Akun_Default };

        btn.disabled = true;
        try {
          await submitMutation(isEdit ? 'UPDATE_BILL' : 'CREATE_BILL', payload, {
            refreshReport: true,
            onSuccess: () => closeLocalModal(MODAL_ID, false),
            successMessage: isEdit ? 'Tagihan diperbarui.' : 'Tagihan baru ditambahkan.'
          });
        } finally { if (btn.isConnected) btn.disabled = false; }
      })
    });
  }

  function openPayBillModal(bill) {
    if (!bill) return notify('Data tagihan tidak ditemukan.', 'warning');
    const id = billId(bill);
    const nama = billName(bill);
    const isCC = String(bill.Jenis || '') === 'CC_PayLater';
    const ccAccounts = isCC ? getAccounts().filter((a) => String(a.Tipe || '').trim() === 'Kartu Kredit') : [];
    const needsCcTarget = isCC && ccAccounts.length > 1;
    const defaultCcId = ccAccounts.length === 1 ? String(accId(ccAccounts[0])) : '';
    const ccOptionsHtml = '<option value="">-- Pilih Kartu Kredit Tujuan --</option>' + ccAccounts.map((a) => {
      const aid = String(accId(a));
      return `<option value="${esc(aid)}">${esc(accName(a))} (${esc(fmtRp(accSaldo(a)))})</option>`;
    }).join('');

    openLocalModal({
      title: `Bayar Tagihan — ${nama}`,
      bodyHtml: `<form id="ff-pb-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-info-box">${isCC
          ? 'Pembayaran <strong>CC_PayLater</strong> akan dicatat sebagai <strong>Transfer 2-sisi</strong> ke akun Kartu Kredit dan mengubah <code>Status_Bayar</code> menjadi <strong>Paid</strong>.'
          : 'Pembayaran akan dicatat ke <strong>Log_Transaksi</strong> dan mengubah <code>Status_Bayar</code> menjadi <strong>Paid</strong>.'}</div>
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-pb-nom">Nominal Bayar (Rp)</label><input id="ff-pb-nom" name="Nominal" type="text" inputmode="numeric" value="${esc(billNominal(bill))}" required /></div>
          <div class="ff-field"><label for="ff-pb-tgl">Tanggal Bayar (WITA)</label><input id="ff-pb-tgl" name="Tanggal" type="date" value="${esc(todayWita())}" required /></div>
        </div>
        <div class="ff-field"><label for="ff-pb-akun">Bayar Dari Akun</label><select id="ff-pb-akun" name="ID_Akun" required>${buildAccountOptions(bill.ID_Akun_Default ?? '', false)}</select></div>
        ${needsCcTarget ? `<div class="ff-field"><label for="ff-pb-tujuan">Akun Kartu Kredit Tujuan</label><select id="ff-pb-tujuan" name="ID_Akun_Tujuan" required>${ccOptionsHtml}</select></div>` : ''}
        <div class="ff-field"><label for="ff-pb-noref">No_Ref (opsional)</label><input id="ff-pb-noref" name="No_Ref" type="text" placeholder="Referensi pembayaran / struk" /></div>
        <div class="ff-field"><label for="ff-pb-cat">Catatan</label><input id="ff-pb-cat" name="Catatan" type="text" value="${esc(`Bayar tagihan ${nama}`)}" /></div>
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-pb-submit">Bayar Sekarang</button>`,
      onMount: (ov) => bindFormSubmit(ov, '#ff-pb-form', '#ff-pb-submit', async (form, btn) => {
        const Nominal = Math.abs(parseMoney(form.Nominal.value));
        const Tanggal = form.Tanggal.value.trim();
        const ID_Akun = form.ID_Akun.value.trim();
        const ID_Akun_Tujuan = needsCcTarget ? form.ID_Akun_Tujuan.value.trim() : defaultCcId;
        const No_Ref = form.No_Ref.value.trim();
        const Catatan = form.Catatan.value.trim();

        if (!(Nominal > 0)) return notify('Nominal harus lebih besar dari 0.', 'warning');
        if (!Tanggal) return notify('Tanggal bayar wajib diisi.', 'warning');
        if (!ID_Akun) return notify('Pilih akun pembayaran.', 'warning');
        if (needsCcTarget && !ID_Akun_Tujuan) return notify('Pilih akun Kartu Kredit tujuan.', 'warning');

        const payload = { ID_Tagihan: id, ID_Akun, Tanggal, Nominal, Catatan, No_Ref };
        if (isCC && ID_Akun_Tujuan) payload.ID_Akun_Tujuan = ID_Akun_Tujuan;

        btn.disabled = true;
        try {
          await submitMutation('PAY_BILL', payload, {
            reloadTx: true,
            refreshReport: true,
            onSuccess: () => closeLocalModal(MODAL_ID, false),
            successMessage: `Tagihan "${nama}" dibayar.`
          });
        } finally { if (btn.isConnected) btn.disabled = false; }
      })
    });
  }

  async function handleToggleBillPaid(id) {
    const bill = findBillById(id);
    if (!bill) return notify('Data tagihan tidak ditemukan.', 'warning');
    if (billStatus(bill) === 'Belum Lunas') return openPayBillModal(bill);

    if (!(await confirmLocal({
      title: 'Batalkan Status Lunas',
      message: `Kembalikan status "${billName(bill)}" ke Pending? Transaksi pembayaran terkait (jika ada) akan disesuaikan server.`,
      confirmText: 'Ya, Jadikan Pending',
      danger: true
    }))) return;

    await submitMutation('UNPAY_BILL', { ID_Tagihan: id }, {
      reloadTx: true, refreshReport: true, successMessage: `Status "${billName(bill)}" dikembalikan ke Pending.`
    });
  }

  async function handleDeleteBill(id) {
    if (!id) return notify('ID_Tagihan tidak ditemukan.', 'warning');
    const b = findBillById(id);
    const label = b ? billName(b) : id;
    if (!(await confirmLocal({ title: 'Hapus Tagihan', message: `Yakin ingin menghapus tagihan "${label}"?`, confirmText: 'Hapus Tagihan', danger: true }))) return;
    await submitMutation('DELETE_BILL', { ID_Tagihan: id }, { refreshReport: true, successMessage: `Tagihan "${label}" dihapus.` });
  }

  // =========================================================================
  // 6. PORTOFOLIO INVESTASI (Portofolio_Investasi)
  // =========================================================================
  const INVEST_TYPES = ['Reksadana', 'Saham', 'Emas', 'Obligasi', 'Deposito', 'Kripto', 'Lainnya'];

  function openInvestModal({ mode = 'create', invest = null } = {}) {
    const isEdit = mode === 'edit' && Boolean(invest);
    const id = isEdit ? invId(invest) : '';
    const jenisInit = isEdit ? String(invest.Jenis ?? 'Reksadana') : 'Reksadana';
    const types = INVEST_TYPES.includes(jenisInit) ? INVEST_TYPES : [jenisInit, ...INVEST_TYPES];

    openLocalModal({
      title: isEdit ? 'Edit Aset Investasi' : 'Tambah Aset Investasi',
      bodyHtml: `<form id="ff-inv-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-inv-nama">Nama Aset</label><input id="ff-inv-nama" name="Nama_Aset" type="text" value="${esc(isEdit ? invName(invest) : '')}" placeholder="Contoh: Emas Antam, BBCA" required /></div>
          <div class="ff-field"><label for="ff-inv-jenis">Jenis</label><select id="ff-inv-jenis" name="Jenis">${types.map((t) => `<option value="${esc(t)}"${jenisInit === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
        </div>
        <div class="ff-field"><label for="ff-inv-unit">Unit / Lot / Gram</label><input id="ff-inv-unit" name="Unit" type="text" inputmode="decimal" value="${esc(isEdit ? invUnit(invest) : '')}" placeholder="Contoh: 10,5 atau 1.000,25" required /></div>
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-inv-beli">Harga Beli Rata (Rp)</label><input id="ff-inv-beli" name="Harga_Beli_Rata" type="text" inputmode="decimal" value="${esc(isEdit ? invAvgPrice(invest) : '')}" required /></div>
          <div class="ff-field"><label for="ff-inv-cur">Harga Sekarang (Rp)</label><input id="ff-inv-cur" name="Harga_Sekarang" type="text" inputmode="decimal" value="${esc(isEdit ? invCurPrice(invest) : '')}" required /></div>
        </div>
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-inv-submit">${isEdit ? 'Simpan Perubahan' : 'Tambah Aset'}</button>`,
      onMount: (ov) => bindFormSubmit(ov, '#ff-inv-form', '#ff-inv-submit', async (form, btn) => {
        const Nama_Aset = form.Nama_Aset.value.trim();
        const Jenis = form.Jenis.value;
        const Unit = parseDecimalNumber(form.Unit.value);
        const Harga_Beli_Rata = parseMoney(form.Harga_Beli_Rata.value);
        const Harga_Sekarang = parseMoney(form.Harga_Sekarang.value);

        if (!Nama_Aset) return notify('Nama Aset wajib diisi.', 'warning');
        if (!(Unit > 0)) return notify('Unit harus lebih besar dari 0.', 'warning');
        if (Harga_Beli_Rata < 0 || Harga_Sekarang < 0) return notify('Harga tidak boleh negatif.', 'warning');

        const payload = isEdit
          ? { ID_Aset: id, Nama_Aset, Jenis, Unit, Harga_Beli_Rata, Harga_Sekarang }
          : { Nama_Aset, Jenis, Unit, Harga_Beli_Rata, Harga_Sekarang };

        btn.disabled = true;
        try {
          await submitMutation(isEdit ? 'UPDATE_INVEST' : 'CREATE_INVEST', payload, {
            refreshReport: true,
            onSuccess: () => closeLocalModal(MODAL_ID, false),
            successMessage: isEdit ? 'Aset diperbarui.' : 'Aset investasi ditambahkan.'
          });
        } finally { if (btn.isConnected) btn.disabled = false; }
      })
    });
  }

  function openUpdateInvestPriceModal(invest) {
    if (!invest) return notify('Data aset tidak ditemukan.', 'warning');
    const id = invId(invest);
    const nama = invName(invest);
    const unit = invUnit(invest);
    const hargaLama = invCurPrice(invest);

    openLocalModal({
      title: `Update Harga — ${nama}`,
      bodyHtml: `<form id="ff-invp-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-hint">Unit: <strong>${esc(unit)}</strong> &bull; Harga lama: <strong>${esc(fmtRp(hargaLama))}</strong></div>
        <div class="ff-field"><label for="ff-invp-harga">Harga Sekarang Baru (Rp / unit)</label><input id="ff-invp-harga" name="Harga_Sekarang" type="text" inputmode="decimal" value="${esc(hargaLama)}" required /></div>
        <div id="ff-invp-prev" class="ff-hint">Estimasi nilai saat ini: <strong>${esc(fmtRp(unit * hargaLama))}</strong></div>
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-invp-submit">Update Harga</button>`,
      onMount: (ov) => {
        const inp = ov.querySelector('#ff-invp-harga');
        const prev = ov.querySelector('#ff-invp-prev');
        inp.addEventListener('input', () => {
          prev.innerHTML = `Estimasi nilai saat ini: <strong>${esc(fmtRp(unit * Math.max(0, parseMoney(inp.value))))}</strong>`;
        });
        bindFormSubmit(ov, '#ff-invp-form', '#ff-invp-submit', async (form, btn) => {
          const Harga_Sekarang = parseMoney(form.Harga_Sekarang.value);
          if (!(Harga_Sekarang > 0)) return notify('Harga Sekarang harus lebih besar dari 0.', 'warning');
          btn.disabled = true;
          try {
            await submitMutation('UPDATE_INVEST_PRICE', { ID_Aset: id, Harga_Sekarang }, {
              refreshReport: true,
              onSuccess: () => closeLocalModal(MODAL_ID, false),
              successMessage: `Harga "${nama}" diperbarui.`
            });
          } finally { if (btn.isConnected) btn.disabled = false; }
        });
      }
    });
  }

  async function handleDeleteInvest(id) {
    if (!id) return notify('ID_Aset tidak ditemukan.', 'warning');
    const inv = findInvestById(id);
    const label = inv ? invName(inv) : id;
    if (!(await confirmLocal({ title: 'Hapus Aset Investasi', message: `Yakin ingin menghapus "${label}" dari portofolio?`, confirmText: 'Hapus Aset', danger: true }))) return;
    await submitMutation('DELETE_INVEST', { ID_Aset: id }, { refreshReport: true, successMessage: `Aset "${label}" dihapus.` });
  }

  // =========================================================================
  // 7. BUDGETING (Budgeting_Bulanan)
  // =========================================================================
  function openBudgetModal({ mode = 'create', bulan = '', budget = null } = {}) {
    const isEdit = mode === 'edit' && Boolean(budget);
    const id = isEdit ? budId(budget) : '';
    const bulanInit = isEdit ? budBulan(budget) : (/^\d{4}-\d{2}$/.test(bulan) ? bulan : getActiveMonth('budget'));

    openLocalModal({
      title: isEdit ? 'Edit Anggaran Bulanan' : 'Tambah Anggaran Bulanan',
      bodyHtml: `<form id="ff-bud-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-bud-bulan">Bulan (YYYY-MM)</label><input id="ff-bud-bulan" name="Bulan_YYYY_MM" type="month" value="${esc(bulanInit)}" required /></div>
          <div class="ff-field"><label for="ff-bud-batas">Batas Budget (Rp)</label><input id="ff-bud-batas" name="Batas_Budget" type="text" inputmode="numeric" value="${esc(isEdit ? budLimit(budget) : '')}" required /></div>
        </div>
        <div class="ff-field"><label for="ff-bud-kat">Nama Kategori</label><select id="ff-bud-kat" name="Nama_Kategori" required>${buildCategoryOptions('expense', isEdit ? budKategori(budget) : '')}</select></div>
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-bud-submit">${isEdit ? 'Simpan Perubahan' : 'Simpan Budget'}</button>`,
      onMount: (ov) => bindFormSubmit(ov, '#ff-bud-form', '#ff-bud-submit', async (form, btn) => {
        const Bulan_YYYY_MM = form.Bulan_YYYY_MM.value.trim();
        const Nama_Kategori = form.Nama_Kategori.value.trim();
        const Batas_Budget = parseMoney(form.Batas_Budget.value);

        if (!VALID_YM_RE.test(Bulan_YYYY_MM)) return notify('Format bulan harus YYYY-MM.', 'warning');
        if (!Nama_Kategori) return notify('Pilih kategori anggaran.', 'warning');
        if (!(Batas_Budget > 0)) return notify('Batas Budget harus lebih besar dari 0.', 'warning');

        const payload = isEdit
          ? { ID_Budget: id, Bulan_YYYY_MM, Nama_Kategori, Batas_Budget }
          : { Bulan_YYYY_MM, Nama_Kategori, Batas_Budget };

        btn.disabled = true;
        try {
          await submitMutation('UPSERT_BUDGET', payload, {
            refreshReport: true,
            onSuccess: () => {
              getState().budgetMonth = Bulan_YYYY_MM;
              closeLocalModal(MODAL_ID, false);
            },
            successMessage: isEdit ? 'Anggaran diperbarui.' : 'Anggaran disimpan.'
          });
        } finally { if (btn.isConnected) btn.disabled = false; }
      })
    });
  }

  function openCopyBudgetPrevModal(bulanRaw = '') {
    const tujuan = /^\d{4}-\d{2}$/.test(bulanRaw) ? bulanRaw : getActiveMonth('budget');
    const asal = getPrevMonth(tujuan);

    openLocalModal({
      title: 'Salin Budget Bulan Sebelumnya',
      bodyHtml: `<form id="ff-bc-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-info-box">Salin batas anggaran per kategori dari bulan asal ke bulan tujuan.</div>
        <div class="ff-row-2">
          <div class="ff-field"><label for="ff-bc-asal">Bulan Asal</label><input id="ff-bc-asal" name="Bulan_Asal" type="month" value="${esc(asal)}" required /></div>
          <div class="ff-field"><label for="ff-bc-tujuan">Bulan Tujuan</label><input id="ff-bc-tujuan" name="Bulan_Tujuan" type="month" value="${esc(tujuan)}" required /></div>
        </div>
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-bc-submit">Salin Budget</button>`,
      onMount: (ov) => bindFormSubmit(ov, '#ff-bc-form', '#ff-bc-submit', async (form, btn) => {
        const Bulan_Asal = form.Bulan_Asal.value.trim();
        const Bulan_Tujuan = form.Bulan_Tujuan.value.trim();
        if (!VALID_YM_RE.test(Bulan_Asal) || !VALID_YM_RE.test(Bulan_Tujuan)) return notify('Bulan wajib berformat YYYY-MM.', 'warning');
        if (Bulan_Asal === Bulan_Tujuan) return notify('Bulan asal dan tujuan tidak boleh sama.', 'warning');
        btn.disabled = true;
        try {
          await submitMutation('COPY_BUDGET_PREV', { Bulan_Asal, Bulan_Tujuan }, {
            refreshReport: true,
            onSuccess: () => {
              getState().budgetMonth = Bulan_Tujuan;
              closeLocalModal(MODAL_ID, false);
            },
            successMessage: `Budget ${Bulan_Asal} disalin ke ${Bulan_Tujuan}.`
          });
        } finally { if (btn.isConnected) btn.disabled = false; }
      })
    });
  }

  async function handleDeleteBudget(id) {
    if (!id) return notify('ID_Budget tidak ditemukan.', 'warning');
    const b = findBudgetById(id);
    const label = b ? `${budKategori(b)} (${budBulan(b)})` : id;
    if (!(await confirmLocal({ title: 'Hapus Anggaran', message: `Yakin ingin menghapus anggaran "${label}"?`, confirmText: 'Hapus Budget', danger: true }))) return;
    await submitMutation('DELETE_BUDGET', { ID_Budget: id }, { refreshReport: true, successMessage: `Anggaran "${label}" dihapus.` });
  }

  // =========================================================================
  // 8. PENGATURAN, KONEKSI API, MODE & DRAFT OFFLINE
  // =========================================================================
  function getStoredApiCreds() {
    if (typeof FF.getApiConfig === 'function') {
      const cfg = FF.getApiConfig();
      if (cfg && typeof cfg === 'object') {
        return {
          url: String(cfg.url || cfg.apiUrl || '').trim(),
          token: String(cfg.token || cfg.apiToken || '').trim()
        };
      }
    }
    const sk = getSK();
    const st = getState();
    return {
      url: String((sk.API_URL ? sGet(sk.API_URL, '') : '') || st.apiUrl || '').trim(),
      token: String((sk.API_TOKEN ? sGet(sk.API_TOKEN, '') : '') || st.apiToken || '').trim()
    };
  }

  // Jangan fallback ke nilai lama apabila elemen input ada namun sengaja dikosongkan user
  function readApiFormValues() {
    if (typeof FF.getApiConfigFormValues === 'function') {
      const urlEl = document.querySelector('#settingApiUrl');
      const tokEl = document.querySelector('#settingApiToken');
      if (urlEl || tokEl) {
        const vals = FF.getApiConfigFormValues();
        const stored = getStoredApiCreds();
        return {
          url: urlEl ? String(vals.apiUrl || '').trim() : stored.url,
          token: tokEl ? String(vals.apiToken || '').trim() : stored.token
        };
      }
    }
    const stored = getStoredApiCreds();
    const urlEl = document.querySelector('#settingApiUrl');
    const tokEl = document.querySelector('#settingApiToken');
    return {
      url: urlEl ? urlEl.value.trim() : stored.url,
      token: tokEl ? tokEl.value.trim() : stored.token
    };
  }

  function validateApiUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) {
      return { ok: false, message: 'URL Web App wajib diisi dan diawali https://' };
    }
    let parsed;
    try {
      parsed = new URL(clean);
    } catch (_) {
      return { ok: false, message: 'Format URL Web App tidak valid.' };
    }
    if (parsed.protocol !== 'https:') {
      return { ok: false, message: 'URL Web App wajib menggunakan protokol https://' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, message: 'URL Web App tidak boleh mengandung kredensial username/password.' };
    }
    if (parsed.hash) {
      return { ok: false, message: 'Hapus bagian #fragment dari URL Web App.' };
    }
    let hasBlockedParam = false;
    parsed.searchParams.forEach((_v, k) => {
      if (QUERY_BLOCKED_PARAM_RE.test(k)) hasBlockedParam = true;
    });
    if (hasBlockedParam) {
      return { ok: false, message: 'Gunakan URL dasar Web App (/exec) tanpa parameter sensitif seperti ?token= atau ?action=. Masukkan token di kolom Token API.' };
    }
    return { ok: true, parsed };
  }

  async function handleSyncNow(btn) {
    const st = getState();
    if (st.isSubmitting || (btn && btn.disabled)) return;
    if (btn) btn.disabled = true;
    st.isSubmitting = true;
    try {
      notify('Menyinkronkan data...', 'info');
      await afterMutationRefresh({
        mode: getCurrentMode(),
        force: true,
        reloadTx: true,
        refreshReport: true,
        renderSidebar: true,
        rethrow: true
      });
      notify('Sinkronisasi selesai.', 'success');
    } catch (err) {
      notify(`Sinkronisasi gagal: ${redactTokenInText(err?.message || 'Periksa koneksi atau URL/Token API.')}`, 'error');
    } finally {
      st.isSubmitting = false;
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function handleSaveApiConfig(btn) {
    const st = getState();
    if (st.isSubmitting || (btn && btn.disabled)) return;
    const { url, token } = readApiFormValues();
    const urlCheck = validateApiUrl(url);
    if (!urlCheck.ok) return notify(urlCheck.message, 'warning');
    if (!token) return notify('Token API wajib diisi.', 'warning');
    const sk = getSK();
    if (!sk.API_URL || !sk.API_TOKEN) return notify('FF.STORAGE_KEYS.API_URL / API_TOKEN belum tersedia.', 'error');

    const prevMode = getCurrentMode();
    const prevStoredUrl = String(sGet(sk.API_URL, '') || '');
    const prevStoredTok = String(sGet(sk.API_TOKEN, '') || '');
    const prevStateUrl = String(st.apiUrl || '');
    const prevStateTok = String(st.apiToken || '');

    if (btn) btn.disabled = true;
    st.isSubmitting = true;
    try {
      sSet(sk.API_URL, url);
      sSet(sk.API_TOKEN, token);
      st.apiUrl = url;
      st.apiToken = token;
      setModeSafe('live');
      notify('Menguji & memuat bulan aktif Live...', 'info');
      await afterMutationRefresh({
        mode: 'live',
        force: true,
        syncAllMonths: true,
        resetTxCache: true,
        reloadTx: true,
        refreshReport: true,
        renderSidebar: true,
        rethrow: true
      });
      notify('Terhubung ke mode Live.', 'success');
    } catch (err) {
      // Rollback penuh kredensial & mode agar app tidak terjebak di koneksi Live yang gagal
      st.apiUrl = prevStateUrl;
      st.apiToken = prevStateTok;
      setModeSafe(prevMode);
      if (prevStoredUrl) sSet(sk.API_URL, prevStoredUrl); else sRemove(sk.API_URL);
      if (prevStoredTok) sSet(sk.API_TOKEN, prevStoredTok); else sRemove(sk.API_TOKEN);
      if (typeof FF.renderSidebar === 'function') { try { await FF.renderSidebar(); } catch (_) {} }
      if (typeof FF.refreshCurrentView === 'function') { try { await FF.refreshCurrentView(); } catch (_) {} }
      notify(`Gagal terhubung ke mode Live: ${redactTokenInText(err?.message || 'Cek URL, Token, CORS, atau timeout.', token)}`, 'error');
    } finally {
      st.isSubmitting = false;
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function handleTestApiConnection(btn) {
    if (btn && btn.disabled) return;
    const { url, token } = readApiFormValues();
    const urlCheck = validateApiUrl(url);
    if (!urlCheck.ok) return notify(urlCheck.message, 'warning');
    if (!token) return notify('Isi Token API terlebih dahulu.', 'warning');

    if (btn) btn.disabled = true;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
    try {
      const testUrl = new URL(urlCheck.parsed.href);
      testUrl.searchParams.set('action', 'INIT');
      testUrl.searchParams.set('token', token);
      const resp = await fetch(testUrl.toString(), {
        method: 'GET', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined
      });
      if (!resp.ok) return notify(`Tes koneksi gagal (HTTP ${resp.status}).`, 'error');
      const data = await resp.json().catch(() => null);
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return notify('Respons API bukan objek JSON valid.', 'error');
      }
      if (String(data.status || '').toLowerCase() === 'ok') {
        const bln = data?.data?.bulan_aktif || data?.data?.bulanAktif || data?.bulan_aktif || data?.bulanAktif || '';
        notify(`Koneksi Live OK${bln ? ` (Bulan aktif: ${bln})` : ''}.`, 'success');
      } else {
        notify(redactTokenInText(data?.message || 'Respons API bukan ok. Cek token & deployment.', token), 'warning');
      }
    } catch (err) {
      notify(err?.name === 'AbortError' ? 'Tes koneksi timeout (>12 detik).' : redactTokenInText(err?.message || 'Gagal terhubung.', token), 'error');
    } finally {
      if (timer) clearTimeout(timer);
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function handleSwitchMode(targetRaw, btn) {
    const st = getState();
    if (st.isSubmitting || (btn && btn.disabled)) return;
    const target = String(targetRaw || '').toLowerCase() === 'live' ? 'live' : 'demo';
    const prevMode = getCurrentMode();
    const prevStateUrl = String(st.apiUrl || '');
    const prevStateTok = String(st.apiToken || '');

    if (target === 'live') {
      const stored = getStoredApiCreds();
      const urlCheck = validateApiUrl(stored.url);
      if (!urlCheck.ok) return notify('Simpan URL API & Token terlebih dahulu sebelum masuk mode Live.', 'warning');
      if (!stored.token) return notify('Simpan URL API & Token terlebih dahulu sebelum masuk mode Live.', 'warning');
      st.apiUrl = stored.url;
      st.apiToken = stored.token;
    }

    if (btn) btn.disabled = true;
    st.isSubmitting = true;
    try {
      setModeSafe(target);
      if (target === 'demo') {
        await afterMutationRefresh({
          mode: 'demo',
          force: true,
          resetDemo: true,
          syncAllMonths: true,
          reloadTx: true,
          refreshReport: true,
          renderSidebar: true,
          rethrow: true
        });
      } else {
        await afterMutationRefresh({
          mode: 'live',
          force: true,
          syncAllMonths: true,
          resetTxCache: prevMode !== 'live',
          reloadTx: true,
          refreshReport: true,
          renderSidebar: true,
          rethrow: true
        });
      }
      notify(`Mode aktif: ${target === 'live' ? 'Live' : 'Demo'}.`, 'success');
    } catch (err) {
      st.apiUrl = prevStateUrl;
      st.apiToken = prevStateTok;
      setModeSafe(prevMode);
      if (typeof FF.renderSidebar === 'function') { try { await FF.renderSidebar(); } catch (_) {} }
      if (typeof FF.refreshCurrentView === 'function') { try { await FF.refreshCurrentView(); } catch (_) {} }
      notify(`Gagal beralih ke mode ${target === 'live' ? 'Live' : 'Demo'}: ${redactTokenInText(err?.message || 'Periksa koneksi atau kredensial API.')}`, 'error');
    } finally {
      st.isSubmitting = false;
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  function validateScoreThresholds(vals) {
    const valW = findSettingValue(vals, 'TARGET_SKOR_WARNING');
    const valH = findSettingValue(vals, 'TARGET_SKOR_HEALTHY');
    if (valW === undefined && valH === undefined) return { ok: true };
    const map = getSettingsMap();
    const mapW = findSettingValue(map, 'TARGET_SKOR_WARNING');
    const mapH = findSettingValue(map, 'TARGET_SKOR_HEALTHY');
    const rawW = valW !== undefined ? valW : (mapW !== undefined ? mapW : '60');
    const rawH = valH !== undefined ? valH : (mapH !== undefined ? mapH : '85');
    if (String(rawW ?? '').trim() === '' || String(rawH ?? '').trim() === '') {
      return { ok: false, message: 'Target skor tidak boleh kosong.' };
    }
    const w = Number(rawW);
    const h = Number(rawH);
    if (!Number.isFinite(w) || !Number.isFinite(h)) return { ok: false, message: 'Target skor harus berupa angka.' };
    if (w < 0 || w > 100 || h < 0 || h > 100) return { ok: false, message: 'Rentang target skor harus 0–100.' };
    if (!(w < h)) return { ok: false, message: 'TARGET_SKOR_WARNING harus lebih kecil dari TARGET_SKOR_HEALTHY.' };
    return { ok: true };
  }

  function validateSettingValues(values) {
    const scoreCheck = validateScoreThresholds(values);
    if (!scoreCheck.ok) return scoreCheck;

    const modeKey = Object.keys(values).find((k) => k.toUpperCase() === 'MODE_TAMPILAN');
    if (modeKey) {
      const m = String(values[modeKey] ?? '').trim().toLowerCase();
      if (!VALID_THEME_MODES.includes(m)) {
        return { ok: false, message: 'MODE_TAMPILAN harus bernilai light, dark, atau auto.' };
      }
      values[modeKey] = m;
    }

    const monthKey = Object.keys(values).find((k) => k.toUpperCase() === 'DEFAULT_BULAN_AKTIF');
    if (monthKey) {
      const bm = String(values[monthKey] ?? '').trim();
      if (!VALID_YM_RE.test(bm)) {
        return { ok: false, message: 'DEFAULT_BULAN_AKTIF wajib berformat YYYY-MM yang valid (tidak boleh kosong).' };
      }
      values[monthKey] = bm;
    }

    const warnKey = Object.keys(values).find((k) => k.toUpperCase() === 'TARGET_SKOR_WARNING');
    if (warnKey) values[warnKey] = Number(values[warnKey]);
    const healthKey = Object.keys(values).find((k) => k.toUpperCase() === 'TARGET_SKOR_HEALTHY');
    if (healthKey) values[healthKey] = Number(values[healthKey]);

    return { ok: true };
  }

  async function handleSaveAppSettings(btn) {
    if (getState().isSubmitting || (btn && btn.disabled)) return;
    const raw = typeof FF.getAppSettingsFormValues === 'function'
      ? FF.getAppSettingsFormValues()
      : (typeof FF.getSettingsFormValues === 'function' ? FF.getSettingsFormValues() : {});
    const values = normalizeSettingsPayload(raw);
    if (!Object.keys(values).length) return notify('Tidak ada data pengaturan aplikasi dari form.', 'warning');

    const check = validateSettingValues(values);
    if (!check.ok) return notify(check.message, 'warning');

    const applyLocalOnly = () => {
      Object.keys(values).forEach((k) => setLocalSetting(k, values[k]));
      const modeVal = findSettingValue(values, 'MODE_TAMPILAN');
      if (modeVal !== undefined) applyThemeMode(modeVal);
      const nextMonth = findSettingValue(values, 'DEFAULT_BULAN_AKTIF');
      if (nextMonth && VALID_YM_RE.test(String(nextMonth)) && typeof FF.setActiveMonth === 'function') {
        FF.setActiveMonth(String(nextMonth), { syncAllMonths: true });
      }
    };

    if (btn) btn.disabled = true;
    try {
      if (getCurrentMode() === 'demo') {
        applyLocalOnly();
        if (typeof FF.recalcDemoMetrics === 'function') FF.recalcDemoMetrics();
        if (typeof FF.refreshReportCache === 'function') FF.refreshReportCache({ resetMonth: true });
        if (typeof FF.renderSidebar === 'function') await FF.renderSidebar();
        if (typeof FF.refreshCurrentView === 'function') await FF.refreshCurrentView();
        syncBadgesSafe();
        return notify('Pengaturan disimpan (mode Demo).', 'success');
      }
      await submitMutation('SAVE_SETTINGS', values, {
        allowQueue: false,
        syncAllMonths: Boolean(findSettingValue(values, 'DEFAULT_BULAN_AKTIF')),
        refreshReport: Boolean(findSettingValue(values, 'DEFAULT_BULAN_AKTIF')),
        renderSidebar: true,
        onSuccess: () => applyLocalOnly(),
        successMessage: 'Pengaturan aplikasi disimpan.'
      });
    } finally { if (btn && btn.isConnected) btn.disabled = false; }
  }

  function openEditSettingModal(key) {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) return notify('Atribut data-key tidak ditemukan.', 'warning');
    if (SETTING_BLOCKED_KEY_RE.test(cleanKey)) {
      return notify('Kredensial / URL API tidak diedit di sini; gunakan panel Koneksi API.', 'warning');
    }
    const upperKey = cleanKey.toUpperCase();
    const map = getSettingsMap();
    const cur = findSettingValue(map, cleanKey) ?? '';
    const isTheme = upperKey === 'MODE_TAMPILAN';
    const isScore = upperKey === 'TARGET_SKOR_WARNING' || upperKey === 'TARGET_SKOR_HEALTHY';
    const isMonth = upperKey === 'DEFAULT_BULAN_AKTIF';
    const inputHtml = isTheme
      ? `<select id="ff-set-val" name="Value">${VALID_THEME_MODES.map((m) => `<option value="${m}"${String(cur).toLowerCase() === m ? ' selected' : ''}>${m}</option>`).join('')}</select>`
      : `<input id="ff-set-val" name="Value" type="${isScore ? 'number' : (isMonth ? 'month' : 'text')}" ${isScore ? 'min="0" max="100" step="1"' : ''} value="${esc(cur)}" />`;

    openLocalModal({
      title: `Edit Pengaturan — ${cleanKey}`,
      bodyHtml: `<form id="ff-set-form" style="display:flex;flex-direction:column;gap:12px">
        <div class="ff-field"><label for="ff-set-val">${esc(cleanKey)}</label>${inputHtml}</div>
        ${isScore ? '<p class="ff-hint">Pastikan <strong>TARGET_SKOR_WARNING &lt; TARGET_SKOR_HEALTHY</strong> dan tidak kosong.</p>' : ''}
      </form>`,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Batal</button><button type="button" class="ff-btn ff-btn-primary" id="ff-set-submit">Simpan</button>`,
      onMount: (ov) => bindFormSubmit(ov, '#ff-set-form', '#ff-set-submit', async (form, btn) => {
        const rawVal = form.Value.value.trim();
        const candidate = { [cleanKey]: rawVal };
        if (isScore && rawVal === '') return notify('Target skor tidak boleh kosong.', 'warning');
        const chk = validateSettingValues(candidate);
        if (!chk.ok) return notify(chk.message, 'warning');
        const val = candidate[cleanKey];

        const applyLocalOnly = () => {
          setLocalSetting(cleanKey, val);
          if (isTheme) applyThemeMode(val);
          closeLocalModal(MODAL_ID, false);
        };
        btn.disabled = true;
        try {
          if (getCurrentMode() === 'demo') {
            applyLocalOnly();
            if (typeof FF.recalcDemoMetrics === 'function') FF.recalcDemoMetrics();
            if (typeof FF.renderSidebar === 'function') await FF.renderSidebar();
            if (typeof FF.refreshCurrentView === 'function') await FF.refreshCurrentView();
            syncBadgesSafe();
            return notify(`${cleanKey} diperbarui (Demo).`, 'success');
          }
          await submitMutation('UPDATE_SETTING', { Key: cleanKey, Value: val }, {
            allowQueue: false,
            renderSidebar: true,
            onSuccess: () => applyLocalOnly(),
            successMessage: `${cleanKey} diperbarui.`
          });
        } finally { if (btn.isConnected) btn.disabled = false; }
      })
    });
  }

  // ---- Draft Offline ----
  const getSafeDrafts = () => (typeof FF.getPendingDrafts === 'function' && Array.isArray(FF.getPendingDrafts()) ? FF.getPendingDrafts() : []);

  function openDraftsModal() {
    const drafts = getSafeDrafts();
    const bodyHtml = drafts.length
      ? `<p class="ff-hint"><strong>${drafts.length}</strong> draf offline menunggu dikirim. Token API tidak pernah disimpan di draf.</p>
        <div class="ff-draft-list">${drafts.map((d, i) => {
          const idB = d.id_batch || d.idBatch || `draft-${i}`;
          const pl = stripSensitiveKeys(d.payload || {});
          const st = String(d.status || 'pending').toLowerCase();
          const showRef = actionSupportsNoRef(d.action, pl);
          return `<div class="ff-draft-item">
            <div class="ff-draft-head"><div><strong>${esc(d.action || 'UNKNOWN')}</strong> <span class="ff-badge${st === 'warning' || st === 'duplicate' ? ' ff-badge-warn' : ''}">${esc(st)}</span></div><span class="ff-hint">${esc(idB)}</span></div>
            ${d.message ? `<div class="ff-hint">${esc(redactTokenInText(d.message))}</div>` : ''}
            ${showRef ? `<div class="ff-field"><label>No_Ref (opsional)</label><input type="text" data-draft-ref="${i}" value="${esc(pl.No_Ref ?? '')}" /></div>` : ''}
            <pre class="ff-draft-pre">${esc(JSON.stringify(pl, null, 2))}</pre>
            <div class="ff-draft-actions">
              <button type="button" class="ff-btn ff-btn-ghost ff-btn-sm" data-draft-del="${esc(idB)}">Hapus</button>
              <button type="button" class="ff-btn ff-btn-primary ff-btn-sm" data-draft-retry="${i}">Kirim Ulang</button>
            </div>
          </div>`;
        }).join('')}</div>`
      : '<div class="ff-info-box">Tidak ada draf offline yang menunggu dikirim.</div>';

    openLocalModal({
      title: 'Antrean Draf Offline',
      wide: true,
      bodyHtml,
      footerHtml: `<button type="button" class="ff-btn ff-btn-ghost" data-ff-mod-close="${MODAL_ID}">Tutup</button>${drafts.length ? '<button type="button" class="ff-btn ff-btn-primary" id="ff-draft-all">Retry Semua</button>' : ''}`,
      onMount: (ov) => {
        const btnAll = ov.querySelector('#ff-draft-all');
        if (btnAll) btnAll.addEventListener('click', async () => {
          await handleRetryDrafts(btnAll);
          if (document.getElementById(MODAL_ID)) openDraftsModal();
        });

        ov.querySelectorAll('[data-draft-del]').forEach((b) => b.addEventListener('click', async () => {
          const idB = b.getAttribute('data-draft-del');
          if (!(await confirmLocal({ title: 'Hapus Draf', message: `Hapus draf "${idB}"?`, confirmText: 'Hapus', danger: true }))) return;
          if (typeof FF.removeDraft === 'function') FF.removeDraft(idB);
          syncBadgesSafe();
          openDraftsModal();
        }));

        ov.querySelectorAll('[data-draft-retry]').forEach((b) => b.addEventListener('click', async () => {
          if (b.disabled || getState().isSubmitting) return;
          const idx = Number(b.getAttribute('data-draft-retry'));
          const d = drafts[idx];
          if (!d || !d.action) return notify('Data draf tidak valid.', 'warning');
          const idB = d.id_batch || d.idBatch || genBatchId(d.action || 'DRAFT');
          const pl = stripSensitiveKeys(d.payload || {});
          const inp = ov.querySelector(`[data-draft-ref="${idx}"]`);
          if (inp) pl.No_Ref = inp.value.trim();

          b.disabled = true;
          try {
            await submitMutation(d.action, pl, {
              id_batch: idB,
              confirm_warning: Boolean(d.confirm_warning),
              allowQueue: true,
              removeOnCancel: false,
              draftLabel: d.label || d.action,
              reloadTx: actionAffectsTx(d.action, pl),
              refreshReport: true,
              onSuccess: () => { if (document.getElementById(MODAL_ID)) openDraftsModal(); },
              onCancelWarning: () => { if (document.getElementById(MODAL_ID)) openDraftsModal(); },
              successMessage: 'Draf berhasil terkirim.'
            });
          } finally { if (b.isConnected) b.disabled = false; }
        }));
      }
    });
  }

  async function handleRetryDrafts(btn) {
    const st = getState();
    if (st.isSubmitting || (btn && btn.disabled)) return;
    if (typeof FF.retryPendingDrafts !== 'function') return notify('FF.retryPendingDrafts belum tersedia di js/core.js.', 'error');
    if (btn) btn.disabled = true;
    st.isSubmitting = true;
    try {
      const summary = await FF.retryPendingDrafts();
      syncBadgesSafe();
      if (summary && summary.skipped) {
        return notify('Mode Demo aktif. Beralih ke mode Live untuk mengirim ulang draf.', 'warning');
      }
      if (summary && typeof summary.total === 'number') {
        if (summary.total === 0) return notify('Tidak ada draf offline untuk dikirim.', 'info');
        if (summary.sent > 0) {
          await afterMutationRefresh({
            mode: getCurrentMode(),
            force: true,
            reloadTx: true,
            refreshReport: true,
            rethrow: true
          });
        }
        const tone = summary.failed === 0 && summary.warnings === 0 ? 'success' : 'warning';
        return notify(`Retry draf selesai: ${summary.sent} terkirim, ${summary.warnings} peringatan, ${summary.failed} gagal.`, tone);
      }
      await afterMutationRefresh({ mode: getCurrentMode(), force: true, reloadTx: true, refreshReport: true, rethrow: true });
      notify('Kirim ulang draf selesai.', 'info');
    } catch (err) {
      notify(redactTokenInText(err?.message || 'Gagal retry draf.'), 'error');
    } finally {
      st.isSubmitting = false;
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function handleResetLocalCache() {
    const ok = await confirmLocal({
      title: 'Reset Cache Lokal',
      bodyHtml: `<div class="ff-warn-box">Cache data lokal (<code>launa_ff_*</code> selain kredensial &amp; draf) akan dibersihkan lalu dimuat ulang.</div>
        <p class="ff-hint" style="margin:0"><strong>Tetap aman (tidak dihapus):</strong> <code>API_URL</code>, <code>API_TOKEN</code>, dan <code>PENDING_DRAFTS</code>.</p>`,
      confirmText: 'Reset Cache',
      danger: true
    });
    if (!ok) return;

    const sk = getSK();
    const keepExact = new Set([sk.API_URL, sk.API_TOKEN, sk.PENDING_DRAFTS].filter(Boolean));
    const keepRe = /token|api_?url|draft|pending|queue/i;
    const appKeys = new Set(Object.values(sk).filter(Boolean));
    let removed = 0;
    try {
      const keys = [];
      for (let i = 0; i < global.localStorage.length; i += 1) {
        const k = global.localStorage.key(i);
        if (k) keys.push(k);
      }
      keys.forEach((k) => {
        if (keepExact.has(k) || keepRe.test(k)) return;
        if (appKeys.has(k) || /^(launa_ff_|ffpro_)/i.test(k)) { sRemove(k); removed += 1; }
      });
      const st = getState();
      st.hideBalances = false;
      st.riwayatFilter = { bulan: getActiveMonth('active'), tipe: 'ALL', periode: 'CURRENT', q: '', page: 1, page_size: 50 };
    } catch (err) {
      return notify(redactTokenInText(err?.message || 'Gagal membersihkan cache.'), 'error');
    }
    try {
      await afterMutationRefresh({
        mode: getCurrentMode(),
        force: true,
        resetTxCache: true,
        reloadTx: true,
        refreshReport: true,
        renderSidebar: true,
        rethrow: true
      });
      notify(`Cache lokal dibersihkan (${removed} item) & data dimuat ulang. Token API & draf tetap aman.`, 'success');
    } catch (err) {
      notify(`Cache lokal dibersihkan (${removed} item), namun gagal memuat ulang: ${redactTokenInText(err?.message || 'Periksa koneksi.')}`, 'warning');
    }
  }

  // =========================================================================
  // 9. DELEGASI 27 data-action (TAHAP 3.5)
  // =========================================================================
  const HANDLED_ACTIONS = new Set([
    'new-goal', 'edit-goal', 'delete-goal', 'goal-add', 'goal-withdraw',
    'new-bill', 'edit-bill', 'delete-bill', 'pay-bill', 'toggle-bill-paid',
    'new-invest', 'edit-invest', 'delete-invest', 'update-invest-price',
    'new-budget', 'copy-budget-prev', 'edit-budget', 'delete-budget',
    'sync-now', 'save-api-config', 'test-api-connection', 'switch-mode',
    'save-app-settings', 'edit-setting', 'open-drafts', 'retry-drafts', 'reset-local-cache'
  ]);

  function bindDelegatedActions() {
    bindEscapeKey();
    if (global.__FF_CRUD_MOD_SETTINGS_BOUND__) return;
    global.__FF_CRUD_MOD_SETTINGS_BOUND__ = true;

    document.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      if (!HANDLED_ACTIONS.has(action)) return;
      e.preventDefault();

      const id = btn.getAttribute('data-id') || btn.dataset.id || '';
      const bulan = btn.getAttribute('data-bulan') || btn.dataset.bulan || '';
      const mode = btn.getAttribute('data-mode') || btn.dataset.mode || '';
      const key = btn.getAttribute('data-key') || btn.dataset.key || '';

      switch (action) {
        case 'new-goal': openGoalModal({ mode: 'create' }); break;
        case 'edit-goal': { const g = findGoalById(id); if (!g) return notify('Goal tidak ditemukan.', 'warning'); openGoalModal({ mode: 'edit', goal: g }); break; }
        case 'delete-goal': handleDeleteGoal(id); break;
        case 'goal-add': openGoalAdjustModal(findGoalById(id), 'ADD'); break;
        case 'goal-withdraw': openGoalAdjustModal(findGoalById(id), 'WITHDRAW'); break;

        case 'new-bill': openBillModal({ mode: 'create' }); break;
        case 'edit-bill': { const b = findBillById(id); if (!b) return notify('Tagihan tidak ditemukan.', 'warning'); openBillModal({ mode: 'edit', bill: b }); break; }
        case 'delete-bill': handleDeleteBill(id); break;
        case 'pay-bill': openPayBillModal(findBillById(id)); break;
        case 'toggle-bill-paid': handleToggleBillPaid(id); break;

        case 'new-invest': openInvestModal({ mode: 'create' }); break;
        case 'edit-invest': { const inv = findInvestById(id); if (!inv) return notify('Aset tidak ditemukan.', 'warning'); openInvestModal({ mode: 'edit', invest: inv }); break; }
        case 'delete-invest': handleDeleteInvest(id); break;
        case 'update-invest-price': openUpdateInvestPriceModal(findInvestById(id)); break;

        case 'new-budget': openBudgetModal({ mode: 'create', bulan }); break;
        case 'copy-budget-prev': openCopyBudgetPrevModal(bulan); break;
        case 'edit-budget': { const bud = findBudgetById(id); if (!bud) return notify('Budget tidak ditemukan.', 'warning'); openBudgetModal({ mode: 'edit', budget: bud }); break; }
        case 'delete-budget': handleDeleteBudget(id); break;

        case 'sync-now': handleSyncNow(btn); break;
        case 'save-api-config': handleSaveApiConfig(btn); break;
        case 'test-api-connection': handleTestApiConnection(btn); break;
        case 'switch-mode': handleSwitchMode(mode, btn); break;
        case 'save-app-settings': handleSaveAppSettings(btn); break;
        case 'edit-setting': openEditSettingModal(key); break;
        case 'open-drafts': openDraftsModal(); break;
        case 'retry-drafts': handleRetryDrafts(btn); break;
        case 'reset-local-cache': handleResetLocalCache(); break;
      }
    });
  }

  if (typeof FF.applyThemeMode !== 'function') {
    FF.applyThemeMode = applyThemeMode;
  }

  FF.crudModulesSettings = {
    openGoalModal, openGoalAdjustModal, handleDeleteGoal,
    openBillModal, openPayBillModal, handleToggleBillPaid, handleDeleteBill,
    openInvestModal, openUpdateInvestPriceModal, handleDeleteInvest,
    openBudgetModal, openCopyBudgetPrevModal, handleDeleteBudget,
    handleSyncNow, handleSaveApiConfig, handleTestApiConnection, handleSwitchMode,
    handleSaveAppSettings, openEditSettingModal, openDraftsModal, handleRetryDrafts,
    handleResetLocalCache, applyThemeMode, stripSensitiveKeys, normalizeSettingsPayload,
    submitMutation, actionAffectsTx
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindDelegatedActions);
  else bindDelegatedActions();
})(window);
// === END OF js/crud-modules-settings.js ===