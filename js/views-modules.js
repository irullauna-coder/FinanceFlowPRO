/**
 * js/views-modules.js
 * Launa Finance Pro V2.0 — Tahap 3.3 (Synced with js/core.js & js/crud-tx-akun.js)
 *
 * Modul Router 11 Menu, Manajemen Sidebar Responsif & Renderer 7 View:
 *   1. Daftar Akun          -> FF.renderAccounts(container)     [#view-accounts]
 *   2. Target Tabungan      -> FF.renderGoals(container)        [#view-goals]
 *   3. Tagihan Rutin        -> FF.renderBills(container)        [#view-bills]
 *   4. Portofolio Investasi -> FF.renderInvestments(container)  [#view-investments]
 *   5. Budgeting & Prediksi -> FF.renderBudgeting(container)    [#view-budget]
 *   6. Panduan Penggunaan   -> FF.renderGuide(container)        [#view-guide]
 *   7. Pengaturan Aplikasi  -> FF.renderSettings(container)     [#view-settings]
 *
 * Router juga memanggil renderer Tahap 3.2 (js/charts-dashboard.js):
 *   - FF.renderDashboard(container)       [#view-dashboard]
 *   - await FF.renderHistory(container)   [#view-history]
 *   - await FF.renderReport(container)    [#view-report]
 *
 * Zona waktu: Asia/Makassar (WITA, UTC+8)
 * Dependensi: window.FF (js/core.js), js/charts-dashboard.js, window.Chart (opsional)
 */
(function (window) {
  'use strict';

  var FF = (window.FF = window.FF || {});
  FF.state = FF.state || {};
  FF.charts = FF.charts || {};

  /* =========================================================================
   * 1. KONSTANTA NAVIGASI 11 MENU, ALIAS & REDAKSI SENSITIF
   * ========================================================================= */

  var DEFAULT_COLOR = '#64748b';
  var ASSET_PALETTE = [
    '#4f46e5', '#10b981', '#0ea5e9', '#f59e0b',
    '#ec4899', '#8b5cf6', '#14b8a6', '#f43f5e'
  ];
  var MONTHS_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'
  ];
  var MONTHS_FULL = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  var SENSITIVE_KEY_RE = /^(token|token_?api|api_?token|auth_?token|access_?token|refresh_?token|api_?key|x-?api-?key|api_?url|secret|client_?secret|password|passwd|authorization)$/i;

  var NAV_ITEMS = [
    { id: 'dashboard',   section: 'UTAMA',    label: 'Dashboard',            shortLabel: 'Home',      icon: '📊', mountId: 'view-dashboard',   kind: 'view' },
    { id: 'add-tx',      section: 'UTAMA',    label: 'Tambah Transaksi',     shortLabel: 'Tambah',    icon: '➕', mountId: null,               kind: 'action', action: 'new-tx' },
    { id: 'history',     section: 'UTAMA',    label: 'Riwayat Transaksi',    shortLabel: 'Riwayat',   icon: '📜', mountId: 'view-history',     kind: 'view' },
    { id: 'accounts',    section: 'KEUANGAN', label: 'Daftar Akun',          shortLabel: 'Akun',      icon: '🏦', mountId: 'view-accounts',    kind: 'view' },
    { id: 'goals',       section: 'KEUANGAN', label: 'Target Tabungan',      shortLabel: 'Target',    icon: '🎯', mountId: 'view-goals',       kind: 'view' },
    { id: 'bills',       section: 'KEUANGAN', label: 'Tagihan Rutin',        shortLabel: 'Tagihan',   icon: '🧾', mountId: 'view-bills',       kind: 'view', badgeKey: 'bills' },
    { id: 'investments', section: 'KEUANGAN', label: 'Portofolio Investasi', shortLabel: 'Investasi', icon: '📈', mountId: 'view-investments', kind: 'view' },
    { id: 'report',      section: 'ANALISIS', label: 'Laporan Keuangan',     shortLabel: 'Laporan',   icon: '📑', mountId: 'view-report',      kind: 'view' },
    { id: 'budget',      section: 'ANALISIS', label: 'Budgeting & Prediksi', shortLabel: 'Budget',    icon: '🧮', mountId: 'view-budget',      kind: 'view' },
    { id: 'guide',       section: 'SISTEM',   label: 'Panduan',              shortLabel: 'Panduan',   icon: '📖', mountId: 'view-guide',       kind: 'view' },
    { id: 'settings',    section: 'SISTEM',   label: 'Pengaturan',           shortLabel: 'Setting',   icon: '⚙️', mountId: 'view-settings',    kind: 'view', badgeKey: 'drafts' }
  ];

  var VIEW_ALIASES = {
    'dashboard': 'dashboard',
    'home': 'dashboard',
    'beranda': 'dashboard',
    'history': 'history',
    'riwayat': 'history',
    'accounts': 'accounts',
    'account': 'accounts',
    'akun': 'accounts',
    'goals': 'goals',
    'goal': 'goals',
    'target': 'goals',
    'bills': 'bills',
    'bill': 'bills',
    'tagihan': 'bills',
    'investments': 'investments',
    'investment': 'investments',
    'investasi': 'investments',
    'portfolio': 'investments',
    'portofolio': 'investments',
    'report': 'report',
    'reports': 'report',
    'laporan': 'report',
    'budget': 'budget',
    'budgeting': 'budget',
    'anggaran': 'budget',
    'guide': 'guide',
    'panduan': 'guide',
    'help': 'guide',
    'settings': 'settings',
    'setting': 'settings',
    'pengaturan': 'settings'
  };

  var KNOWN_SETTINGS_META = [
    { key: 'NAMA_SAPAAN',           label: 'Nama Sapaan',            type: 'text',     desc: 'Nama panggilan di sidebar & header aplikasi' },
    { key: 'TARGET_SKOR_HEALTHY',   label: 'Batas Skor Healthy',     type: 'number',   desc: 'Skor minimal kategori Healthy (default: 85)', min: 1, max: 100 },
    { key: 'TARGET_SKOR_WARNING',   label: 'Batas Skor Warning',     type: 'number',   desc: 'Skor minimal kategori Warning (default: 60)', min: 0, max: 99 },
    { key: 'DEFAULT_BULAN_AKTIF',   label: 'Default Bulan Aktif',    type: 'month',    desc: 'Format YYYY-MM untuk periode awal dashboard' },
    { key: 'MODE_TAMPILAN',         label: 'Mode Tampilan',          type: 'select',   desc: 'Preferensi tema antarmuka', options: ['light', 'dark', 'auto'] },
    { key: 'TIMEZONE',              label: 'Zona Waktu',             type: 'text',     desc: 'Standar waktu aplikasi (Asia/Makassar / WITA)' },
    { key: 'CURRENCY',              label: 'Mata Uang',              type: 'text',     desc: 'Kode mata uang utama (IDR)' },
    { key: 'VERSI_APP',             label: 'Versi Aplikasi',         type: 'readonly', desc: 'Versi skema Launa Finance Pro' }
  ];

  /* =========================================================================
   * 2. HELPER AMAN (REUSE KONTRAK js/core.js)
   * ========================================================================= */

  function hasFiniteNum(val) {
    if (val === null || val === undefined || val === '') return false;
    return Number.isFinite(Number(val));
  }

  function toNum(val, fallback) {
    if (!hasFiniteNum(val)) {
      return fallback === undefined ? 0 : fallback;
    }
    return Number(val);
  }

  function toZeroNum(val) {
    return hasFiniteNum(val) ? Number(val) : 0;
  }

  function isDarkTheme() {
    var root = document.documentElement;
    if (!root) return false;
    return root.getAttribute('data-theme') === 'dark' || root.classList.contains('dark');
  }

  function redactTokenInText(text) {
    var s = typeof FF.redactSensitiveText === 'function'
      ? String(FF.redactSensitiveText(text))
      : String(text === null || text === undefined ? '' : text);
    var activeTok = String((FF.state && FF.state.apiToken) || '').trim();
    if (activeTok.length >= 4) {
      s = s.split(activeTok).join('***');
    }
    return s
      .replace(/([?&](?:token|api_?token|auth_?token|access_?token|refresh_?token|api_?key|secret|password|passwd)=)[^&#\s"'<>]+/gi, '$1***')
      .replace(/("(?:token|token_?api|api_?token|auth_?token|access_?token|refresh_?token|api_?key|secret|password|passwd)"\s*:\s*")[^"]*"/gi, '$1***"')
      .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***');
  }

  function stripSensitive(input, seen) {
    if (typeof FF.stripSensitive === 'function' && !seen) {
      return FF.stripSensitive(input);
    }
    var visited = seen || [];
    if (input === null || typeof input !== 'object') {
      return typeof input === 'string' ? redactTokenInText(input) : input;
    }
    if (visited.indexOf(input) !== -1) return undefined;
    visited.push(input);
    if (Array.isArray(input)) {
      var arrOut = [];
      for (var i = 0; i < input.length; i++) {
        var elem = input[i];
        if (elem && typeof elem === 'object' && typeof elem.Key === 'string' && SENSITIVE_KEY_RE.test(elem.Key.trim())) {
          continue;
        }
        arrOut.push(stripSensitive(elem, visited));
      }
      return arrOut;
    }
    var objOut = {};
    var keys = Object.keys(input);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (SENSITIVE_KEY_RE.test(key)) continue;
      var val = input[key];
      if (typeof val === 'function' || val === undefined) continue;
      objOut[key] = stripSensitive(val, visited);
    }
    return objOut;
  }

  function esc(val) {
    if (typeof FF.escapeHtml === 'function') {
      return FF.escapeHtml(val);
    }
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function csvCell(val) {
    if (typeof FF.csvEscape === 'function') {
      return FF.csvEscape(val);
    }
    var s = String(val === null || val === undefined ? '' : val);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    if (/[",\r\n]/.test(s)) {
      s = '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function safeHex(hex, fallback) {
    var s = String(hex || '').trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
    return fallback || DEFAULT_COLOR;
  }

  function fmtRp(val) {
    var n = toZeroNum(val);
    if (typeof FF.fmtRp === 'function') return FF.fmtRp(n);
    if (typeof FF.formatRp === 'function') return FF.formatRp(n);
    if (typeof FF.formatRupiah === 'function') return FF.formatRupiah(n);
    var abs = Math.abs(Math.round(n));
    var out = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '-Rp ' : 'Rp ') + out;
  }

  function fmtShortRp(val) {
    var n = toZeroNum(val);
    var abs = Math.abs(n);
    var sign = n < 0 ? '-' : '';
    if (abs >= 1e9) return sign + (abs / 1e9).toFixed(1).replace('.', ',') + ' M';
    if (abs >= 1e6) return sign + (abs / 1e6).toFixed(abs % 1e6 === 0 ? 0 : 1).replace('.', ',') + ' jt';
    if (abs >= 1e3) return sign + Math.round(abs / 1e3) + ' rb';
    return sign + String(Math.round(abs));
  }

  function fmtUnit(val) {
    var n = toZeroNum(val);
    try {
      return new Intl.NumberFormat('id-ID', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 6
      }).format(n);
    } catch (_e) {
      return String(n);
    }
  }

  function fmtPct(val, opts) {
    var cfg = {
      decimals: opts && typeof opts.decimals === 'number' ? opts.decimals : 1,
      showPlus: !!(opts && opts.showPlus)
    };
    if (typeof FF.fmtPct === 'function') {
      return FF.fmtPct(toZeroNum(val), cfg);
    }
    var n = toZeroNum(val);
    var sign = cfg.showPlus && n > 0 ? '+' : '';
    return sign + n.toFixed(cfg.decimals).replace('.', ',') + '%';
  }

  function normalizeMonthText(text) {
    return String(text === null || text === undefined ? '' : text).replace(/\bAgu\b/g, 'Ags');
  }

  function fmtMonthLabel(ym, shortForm) {
    var s = String(ym || '').trim();
    if (typeof FF.formatMonthLabel === 'function' && /^\d{4}-\d{2}$/.test(s)) {
      return normalizeMonthText(FF.formatMonthLabel(s, !!shortForm));
    }
    var m = s.match(/^(\d{4})-(\d{2})$/);
    if (m) {
      var idx = parseInt(m[2], 10) - 1;
      if (idx >= 0 && idx < 12) {
        return (shortForm ? MONTHS_SHORT[idx] : MONTHS_FULL[idx]) + ' ' + m[1];
      }
    }
    return normalizeMonthText(s || '-');
  }

  function fmtDateShort(ymd) {
    var s = String(ymd || '').trim();
    if (!s) return '-';
    if (typeof FF.formatDateShort === 'function') {
      return normalizeMonthText(FF.formatDateShort(s));
    }
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      var idx = parseInt(m[2], 10) - 1;
      return Number(m[3]) + ' ' + (MONTHS_SHORT[idx] || m[2]) + ' ' + m[1];
    }
    return normalizeMonthText(s);
  }

  function fmtDueDateText(val) {
    var s = String(val === null || val === undefined ? '' : val).trim();
    if (!s) return '-';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return fmtDateShort(s.slice(0, 10));
    if (/^\d{1,2}$/.test(s)) return 'Tgl ' + Number(s) + ' setiap bulan';
    return normalizeMonthText(s);
  }

  function fmtGoalDeadline(val) {
    var s = String(val === null || val === undefined ? '' : val).trim();
    if (!s) return 'Tanpa tenggat';
    if (/^\d{4}-\d{2}$/.test(s)) return fmtMonthLabel(s, true);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return fmtDateShort(s.slice(0, 10));
    return normalizeMonthText(s);
  }

  function todayWita() {
    if (typeof FF.todayWita === 'function') {
      return String(FF.todayWita()).slice(0, 10);
    }
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Makassar',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());
    } catch (_e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function getSetting(key, fallback) {
    if (typeof FF.getSetting === 'function') {
      var got = FF.getSetting(key, fallback);
      if (got !== null && got !== undefined && got !== '') return String(got);
    }
    var raw = FF.state.pengaturan_app;
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        if (raw[i] && String(raw[i].Key || '') === String(key)) {
          var v = raw[i].Value;
          return v !== null && v !== undefined && v !== '' ? String(v) : String(fallback || '');
        }
      }
    } else if (raw && typeof raw === 'object' && raw[key] !== undefined && raw[key] !== null && raw[key] !== '') {
      return String(raw[key]);
    }
    return fallback === undefined ? '' : String(fallback);
  }

  function getSettingsMap() {
    var map = {};
    var raw = FF.state.pengaturan_app;
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var row = raw[i];
        if (row && row.Key) {
          var rk = String(row.Key).trim();
          if (!rk) continue;
          map[rk] = {
            Key: rk,
            Value: row.Value !== undefined && row.Value !== null ? String(row.Value) : '',
            Keterangan: row.Keterangan ? String(row.Keterangan) : ''
          };
        }
      }
    } else if (raw && typeof raw === 'object') {
      Object.keys(raw).forEach(function (k) {
        map[k] = {
          Key: k,
          Value: raw[k] !== undefined && raw[k] !== null ? String(raw[k]) : '',
          Keterangan: ''
        };
      });
    }
    return map;
  }

  function getActiveMonth() {
    if (typeof FF.getActiveMonth === 'function') {
      var fromCore = String(FF.getActiveMonth('active') || '').trim();
      if (/^\d{4}-\d{2}$/.test(fromCore)) return fromCore;
    }
    var s = FF.state || {};
    var c = s.bulan_aktif || s.active_month || s.activeMonth || s.bulanAktif || s.baseBulanAktif || getSetting('DEFAULT_BULAN_AKTIF', '');
    if (/^\d{4}-\d{2}$/.test(String(c))) return String(c);
    var tren = Array.isArray(s.tren_6_bulan) ? s.tren_6_bulan : [];
    for (var i = tren.length - 1; i >= 0; i--) {
      if (tren[i] && /^\d{4}-\d{2}$/.test(String(tren[i].bulan || ''))) {
        return String(tren[i].bulan);
      }
    }
    return todayWita().slice(0, 7);
  }

  function shiftYearMonth(ym, delta) {
    var m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return todayWita().slice(0, 7);
    var dt = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1 + delta, 1);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
  }

  function buildMonthOptions(extraList) {
    var map = {};
    var anchor = getActiveMonth();
    var todayYm = todayWita().slice(0, 7);
    if (todayYm > anchor) anchor = todayYm;
    var i;
    for (i = -1; i < 12; i++) {
      map[shiftYearMonth(anchor, -i)] = true;
    }
    var tren = Array.isArray(FF.state.tren_6_bulan) ? FF.state.tren_6_bulan : [];
    for (i = 0; i < tren.length; i++) {
      if (tren[i] && /^\d{4}-\d{2}$/.test(String(tren[i].bulan || ''))) {
        map[String(tren[i].bulan)] = true;
      }
    }
    var budgets = Array.isArray(FF.state.budgeting_bulanan) ? FF.state.budgeting_bulanan : [];
    for (i = 0; i < budgets.length; i++) {
      if (!isActiveRecord(budgets[i])) continue;
      var bm = String((budgets[i] && budgets[i].Bulan_YYYY_MM) || '');
      if (/^\d{4}-\d{2}$/.test(bm)) map[bm] = true;
    }
    if (Array.isArray(extraList)) {
      for (i = 0; i < extraList.length; i++) {
        var ex = String(extraList[i] || '');
        if (/^\d{4}-\d{2}$/.test(ex)) map[ex] = true;
      }
    }
    return Object.keys(map).sort().reverse();
  }

  function isActiveRecord(rec) {
    if (typeof FF.isActiveRecord === 'function') return FF.isActiveRecord(rec);
    if (!rec || typeof rec !== 'object') return false;
    var raw = rec.Status === undefined || rec.Status === null || rec.Status === '' ? 'ACTIVE' : rec.Status;
    return String(raw).trim().toUpperCase() === 'ACTIVE';
  }

  function isLiabilityAccountType(tipe) {
    return /kredit|credit|\bcc\b|paylater|hutang|utang|pinjaman|loan/i.test(String(tipe || ''));
  }

  function isInvestmentAccountType(tipe) {
    return /invest|saham|reksa|obligasi|emas|kripto|crypto|deposito/i.test(String(tipe || ''));
  }

  function getAccountName(idAkun) {
    var id = String(idAkun || '').trim();
    if (!id) return '-';
    var list = Array.isArray(FF.state.master_akun) ? FF.state.master_akun : [];
    var deletedFallback = '';
    for (var i = 0; i < list.length; i++) {
      var acc = list[i];
      if (!acc || String(acc.ID_Akun || '').trim() !== id) continue;
      var nm = String(acc.Nama_Akun || id);
      if (isActiveRecord(acc)) return nm;
      if (!deletedFallback) deletedFallback = nm + ' (nonaktif)';
    }
    return deletedFallback || id;
  }

  function getCategoryMeta(namaKategori) {
    var name = String(namaKategori || '').trim();
    if (typeof FF.getCategoryMeta === 'function') {
      var meta = FF.getCategoryMeta(name);
      if (meta && typeof meta === 'object') {
        return {
          Warna_Hex: safeHex(meta.Warna_Hex, DEFAULT_COLOR),
          Ikon_Huruf: String(meta.Ikon_Huruf || (name ? name.charAt(0).toUpperCase() : '?')),
          Jenis: String(meta.Jenis || '')
        };
      }
    }
    var list = Array.isArray(FF.state.master_kategori) ? FF.state.master_kategori : [];
    var lower = name.toLowerCase();
    var deletedMatch = null;
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row || String(row.Nama_Kategori || '').trim().toLowerCase() !== lower) continue;
      var info = {
        Warna_Hex: safeHex(row.Warna_Hex, DEFAULT_COLOR),
        Ikon_Huruf: String(row.Ikon_Huruf || (name ? name.charAt(0).toUpperCase() : '?')),
        Jenis: String(row.Jenis || '')
      };
      if (isActiveRecord(row)) return info;
      if (!deletedMatch) deletedMatch = info;
    }
    return deletedMatch || {
      Warna_Hex: DEFAULT_COLOR,
      Ikon_Huruf: name ? name.charAt(0).toUpperCase() : '?',
      Jenis: ''
    };
  }

  function getPendingDraftsList() {
    if (typeof FF.getPendingDrafts === 'function') {
      var fromFn = FF.getPendingDrafts();
      if (Array.isArray(fromFn)) return fromFn;
    }
    if (Array.isArray(FF.state.pending_drafts)) return FF.state.pending_drafts;
    if (Array.isArray(FF.state.pendingDrafts)) return FF.state.pendingDrafts;
    var key = (FF.STORAGE_KEYS && (FF.STORAGE_KEYS.PENDING_DRAFTS || FF.STORAGE_KEYS.pendingDrafts)) || 'ffpro_pending_drafts';
    try {
      var raw = window.localStorage.getItem(key);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function getApiConfig() {
    var keys = FF.STORAGE_KEYS || {};
    var urlKey = keys.API_URL || keys.apiUrl || 'ffpro_api_url';
    var tokenKey = keys.API_TOKEN || keys.apiToken || 'ffpro_api_token';
    if (typeof FF.getApiConfig === 'function') {
      var coreCfg = FF.getApiConfig();
      if (coreCfg && typeof coreCfg === 'object') {
        return {
          url: String(coreCfg.url || coreCfg.apiUrl || '').trim(),
          token: String(coreCfg.token || coreCfg.apiToken || '').trim(),
          urlKey: coreCfg.urlKey || urlKey,
          tokenKey: coreCfg.tokenKey || tokenKey
        };
      }
    }
    var url = '';
    var token = '';
    try {
      url = String(window.localStorage.getItem(urlKey) || '').trim();
      token = String(window.localStorage.getItem(tokenKey) || '').trim();
    } catch (_e) {
      url = String((FF.state && FF.state.apiUrl) || '').trim();
      token = String((FF.state && FF.state.apiToken) || '').trim();
    }
    return { url: url, token: token, urlKey: urlKey, tokenKey: tokenKey };
  }

  function destroyChart(key) {
    if (typeof FF.destroyChart === 'function') {
      FF.destroyChart(key);
      return;
    }
    if (FF.charts && FF.charts[key] && typeof FF.charts[key].destroy === 'function') {
      try {
        FF.charts[key].destroy();
      } catch (_e) {
        // Abaikan
      }
      delete FF.charts[key];
    }
  }

  function getContainer(arg, defaultId) {
    if (arg && typeof arg === 'object' && arg.nodeType === 1) return arg;
    if (typeof arg === 'string' && arg) {
      return document.getElementById(arg) || document.querySelector(arg);
    }
    return document.getElementById(defaultId);
  }

  function notify(msg, type) {
    var safeMsg = redactTokenInText(msg);
    if (typeof FF.toast === 'function') {
      FF.toast(safeMsg, type || 'info');
      return;
    }
    if (typeof FF.showToast === 'function') {
      FF.showToast(safeMsg, type || 'info');
      return;
    }
    if (window.console && console.log) {
      console.log('[Launa Finance Pro ' + (type || 'info') + '] ' + safeMsg);
    }
  }

  function downloadFile(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function downloadCsv(filename, headers, rows) {
    var lines = [headers.map(csvCell).join(',')];
    for (var i = 0; i < rows.length; i++) {
      lines.push(rows[i].map(csvCell).join(','));
    }
    downloadFile(filename, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8;');
  }

  function ensureModuleStateDefaults() {
    if (!FF.state.activeView) FF.state.activeView = 'dashboard';
    if (!FF.state.accountsFilter || typeof FF.state.accountsFilter !== 'object') {
      FF.state.accountsFilter = { tipe: 'ALL', q: '' };
    }
    if (!FF.state.goalsFilter || typeof FF.state.goalsFilter !== 'object') {
      FF.state.goalsFilter = { status: 'ALL' };
    }
    if (!FF.state.billsFilter || typeof FF.state.billsFilter !== 'object') {
      FF.state.billsFilter = { status: 'ALL', jenis: 'ALL' };
    }
    if (!FF.state.investFilter || typeof FF.state.investFilter !== 'object') {
      FF.state.investFilter = { jenis: 'ALL', q: '' };
    }
    if (!FF.state.budgetMonth || !/^\d{4}-\d{2}$/.test(String(FF.state.budgetMonth))) {
      FF.state.budgetMonth = getActiveMonth();
    }
    if (typeof FF.state.budgetSimCutPct !== 'number') {
      FF.state.budgetSimCutPct = 15;
    }
  }

  function getAppMode() {
    if (typeof FF.getMode === 'function') {
      var coreMode = String(FF.getMode() || '').toLowerCase();
      if (coreMode === 'live' || coreMode === 'demo') return coreMode;
    }
    var raw = String(FF.state.mode || '').toLowerCase();
    if (raw === 'live' || raw === 'demo') return raw;
    if (FF.state.isDemo === true) return 'demo';
    if (FF.state.isDemo === false) return 'live';
    var cfg = getApiConfig();
    return cfg.url && cfg.token ? 'live' : 'demo';
  }

  function isBillPaid(bill) {
    return String((bill && bill.Status_Bayar) || '').trim().toLowerCase() === 'paid';
  }

  /* =========================================================================
   * 3. ROUTER 11 MENU & MANAJEMEN SIDEBAR RESPONSIF
   * ========================================================================= */

  function normalizeViewId(raw) {
    var key = String(raw || '').trim().toLowerCase().replace(/^#/, '').replace(/^view-/, '');
    return VIEW_ALIASES[key] || 'dashboard';
  }

  function getNavItemById(id) {
    for (var i = 0; i < NAV_ITEMS.length; i++) {
      if (NAV_ITEMS[i].id === id) return NAV_ITEMS[i];
    }
    return NAV_ITEMS[0];
  }

  function getPendingBillsCount() {
    var list = Array.isArray(FF.state.tagihan_rutin) ? FF.state.tagihan_rutin : [];
    var count = 0;
    for (var i = 0; i < list.length; i++) {
      if (isActiveRecord(list[i]) && !isBillPaid(list[i])) {
        count++;
      }
    }
    return count;
  }

  function getSidebarElement() {
    return document.getElementById('sidebar') || document.getElementById('appSidebar');
  }

  function getBackdropElement() {
    return document.getElementById('sidebarBackdrop') || document.getElementById('appBackdrop');
  }

  function toggleSidebar(forceOpen) {
    var sidebar = getSidebarElement();
    var backdrop = getBackdropElement();
    var toggleBtn = document.getElementById('sidebarToggleBtn');
    if (!sidebar) return;

    var willOpen = typeof forceOpen === 'boolean'
      ? forceOpen
      : !sidebar.classList.contains('is-open');

    sidebar.classList.toggle('is-open', willOpen);
    if (backdrop) {
      backdrop.classList.toggle('is-open', willOpen);
      backdrop.hidden = !willOpen;
    }
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    }
    document.body.classList.toggle('ff-sidebar-open', willOpen);
  }

  function updateNavBadges() {
    var pendingBills = getPendingBillsCount();
    var pendingDrafts = getPendingDraftsList().length;

    var billsBadges = document.querySelectorAll('[data-nav-badge="bills"]');
    for (var i = 0; i < billsBadges.length; i++) {
      billsBadges[i].textContent = pendingBills > 0 ? String(pendingBills) : '';
      billsBadges[i].hidden = pendingBills <= 0;
    }

    var draftBadges = document.querySelectorAll('[data-nav-badge="drafts"]');
    for (var j = 0; j < draftBadges.length; j++) {
      draftBadges[j].textContent = pendingDrafts > 0 ? String(pendingDrafts) : '';
      draftBadges[j].hidden = pendingDrafts <= 0;
    }

    var modeChips = document.querySelectorAll('[data-ff-mode-chip]');
    var mode = getAppMode();
    for (var k = 0; k < modeChips.length; k++) {
      modeChips[k].textContent = mode === 'live' ? 'LIVE' : 'DEMO';
      modeChips[k].classList.toggle('is-live', mode === 'live');
      modeChips[k].classList.toggle('is-demo', mode !== 'live');
    }

    var greetingEls = document.querySelectorAll('[data-ff-greeting]');
    var sapaan = getSetting('NAMA_SAPAAN', 'Boss!');
    for (var g = 0; g < greetingEls.length; g++) {
      greetingEls[g].textContent = sapaan;
    }
  }

  function renderSidebar(containerArg) {
    var sidebar = containerArg ? getContainer(containerArg, 'sidebar') : getSidebarElement();
    if (!sidebar) return;

    var activeView = normalizeViewId(FF.state.activeView || 'dashboard');
    var sapaan = getSetting('NAMA_SAPAAN', 'Boss!');
    var mode = getAppMode();
    var versi = 'V2.0';
    var tzRaw = getSetting('TIMEZONE', 'Asia/Makassar');
    var tzLabel = tzRaw === 'Asia/Makassar' ? 'WITA (UTC+8)' : tzRaw;
    var connLabel = !navigator.onLine ? 'Offline' : (mode === 'live' ? 'Terhubung Live' : 'Mode Demo Lokal');
    var sections = ['UTAMA', 'KEUANGAN', 'ANALISIS', 'SISTEM'];

    var navHtml = '';
    for (var s = 0; s < sections.length; s++) {
      var secName = sections[s];
      navHtml += '<div class="ff-nav-section-label">' + esc(secName) + '</div><ul class="ff-nav-list">';
      for (var i = 0; i < NAV_ITEMS.length; i++) {
        var item = NAV_ITEMS[i];
        if (item.section !== secName) continue;
        var isCurrent = item.kind === 'view' && item.id === activeView;
        var attrHtml = item.kind === 'action'
          ? 'data-action="' + esc(item.action) + '" data-sidebar-close="1"'
          : 'data-action="goto-view" data-view="' + esc(item.id) + '"';
        var badgeHtml = '';
        if (item.badgeKey === 'bills') {
          badgeHtml = '<span class="ff-nav-badge ff-nav-badge-warn" data-nav-badge="bills" hidden></span>';
        } else if (item.badgeKey === 'drafts') {
          badgeHtml = '<span class="ff-nav-badge ff-nav-badge-info" data-nav-badge="drafts" hidden></span>';
        }
        navHtml += (
          '<li>' +
            '<button type="button" class="ff-nav-item' + (isCurrent ? ' is-active' : '') + '"' +
              ' ' + attrHtml +
              (item.kind === 'view' ? ' data-nav-id="' + esc(item.id) + '"' : '') +
              (isCurrent ? ' aria-current="page"' : '') + '>' +
              '<span class="ff-nav-icon" aria-hidden="true">' + esc(item.icon) + '</span>' +
              '<span class="ff-nav-label">' + esc(item.label) + '</span>' +
              badgeHtml +
            '</button>' +
          '</li>'
        );
      }
      navHtml += '</ul>';
    }

    sidebar.innerHTML = (
      '<div class="ff-sidebar-head">' +
        '<div class="ff-brand">' +
          '<span class="ff-brand-mark">LP</span>' +
          '<div class="ff-brand-text">' +
            '<div class="ff-brand-name">Launa Finance Pro</div>' +
            '<div class="ff-brand-ver" id="sidebarAppVersion">' + esc(versi) + '</div>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="ff-sidebar-close ff-mobile-only" data-action="sidebar-close" aria-label="Tutup menu">&times;</button>' +
      '</div>' +

      '<div class="ff-sidebar-user">' +
        '<div>' +
          '<div class="ff-sidebar-hello">Halo, <strong data-ff-greeting>' + esc(sapaan) + '</strong></div>' +
          '<div class="ff-sidebar-date" id="sidebarTimezone">' + esc(fmtDateShort(todayWita())) + ' · ' + esc(tzLabel) + '</div>' +
        '</div>' +
        '<span id="sidebarModeChip" class="ff-mode-chip ' + (mode === 'live' ? 'is-live' : 'is-demo') + '" data-ff-mode-chip>' +
          (mode === 'live' ? 'LIVE' : 'DEMO') +
        '</span>' +
      '</div>' +

      '<nav class="ff-sidebar-nav" aria-label="Menu utama">' + navHtml + '</nav>' +

      '<div class="ff-sidebar-foot">' +
        '<div class="ff-sidebar-meta">' +
          '<span>Status Koneksi</span>' +
          '<span id="sidebarConnStatus">' + esc(connLabel) + '</span>' +
        '</div>' +
        '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline ff-w-full" data-action="sync-now">↻ Sinkronkan Data</button>' +
      '</div>'
    );

    updateNavBadges();
  }

  function syncActiveNavIndicators(viewId) {
    var navBtns = document.querySelectorAll('[data-nav-id]');
    for (var i = 0; i < navBtns.length; i++) {
      var active = navBtns[i].getAttribute('data-nav-id') === viewId;
      navBtns[i].classList.toggle('is-active', active);
      if (active) {
        navBtns[i].setAttribute('aria-current', 'page');
      } else {
        navBtns[i].removeAttribute('aria-current');
      }
    }

    var bottomBtns = document.querySelectorAll('[data-bottom-nav]');
    for (var j = 0; j < bottomBtns.length; j++) {
      var bActive = bottomBtns[j].getAttribute('data-bottom-nav') === viewId;
      bottomBtns[j].classList.toggle('is-active', bActive);
    }

    var item = getNavItemById(viewId);
    var titleEl = document.getElementById('pageTitle') || document.getElementById('mobileHeaderTitle');
    if (titleEl && item) {
      titleEl.textContent = item.label;
    }
  }

  function renderViewById(viewId, options) {
    var opts = options || {};
    var item = getNavItemById(viewId);
    var mountEl = item.mountId ? document.getElementById(item.mountId) : null;
    if (!mountEl) return Promise.resolve();

    try {
      if (viewId === 'dashboard' && typeof FF.renderDashboard === 'function') {
        FF.renderDashboard(mountEl);
      } else if (viewId === 'history' && typeof FF.renderHistory === 'function') {
        return Promise.resolve(FF.renderHistory(mountEl)).catch(function (err) {
          notify((err && err.message) || 'Gagal memuat riwayat transaksi.', 'error');
        });
      } else if (viewId === 'report' && typeof FF.renderReport === 'function') {
        return Promise.resolve(FF.renderReport(mountEl, opts)).catch(function (err) {
          notify((err && err.message) || 'Gagal memuat laporan keuangan.', 'error');
        });
      } else if (viewId === 'accounts') {
        if (typeof FF.renderAccounts === 'function') FF.renderAccounts(mountEl);
        else renderAccounts(mountEl);
      } else if (viewId === 'goals') {
        if (typeof FF.renderGoals === 'function') FF.renderGoals(mountEl);
        else renderGoals(mountEl);
      } else if (viewId === 'bills') {
        if (typeof FF.renderBills === 'function') FF.renderBills(mountEl);
        else renderBills(mountEl);
      } else if (viewId === 'investments') {
        if (typeof FF.renderInvestments === 'function') FF.renderInvestments(mountEl);
        else renderInvestments(mountEl);
      } else if (viewId === 'budget') {
        if (typeof FF.renderBudget === 'function') FF.renderBudget(mountEl);
        else if (typeof FF.renderBudgeting === 'function') FF.renderBudgeting(mountEl);
        else renderBudgeting(mountEl);
      } else if (viewId === 'guide') {
        if (typeof FF.renderGuide === 'function') FF.renderGuide(mountEl);
        else renderGuide(mountEl);
      } else if (viewId === 'settings') {
        if (typeof FF.renderSettings === 'function') FF.renderSettings(mountEl);
        else renderSettings(mountEl);
      }
    } catch (err) {
      mountEl.innerHTML = (
        '<div class="ff-card ff-error-state">' +
          '<p>Gagal menampilkan halaman: ' + esc(redactTokenInText(err && err.message ? err.message : 'Error tidak dikenal')) + '</p>' +
        '</div>'
      );
    }
    return Promise.resolve();
  }

  function navigate(rawViewId, options) {
    ensureModuleStateDefaults();
    var opts = options || {};
    var viewId = normalizeViewId(rawViewId);
    var item = getNavItemById(viewId);

    FF.state.activeView = viewId;

    var allViews = document.querySelectorAll('.ff-view');
    for (var i = 0; i < allViews.length; i++) {
      var isTarget = allViews[i].id === item.mountId;
      allViews[i].hidden = !isTarget;
      allViews[i].classList.toggle('is-active', isTarget);
    }

    syncActiveNavIndicators(viewId);
    toggleSidebar(false);
    updateNavBadges();

    if (opts.updateHash !== false && window.history && typeof window.history.replaceState === 'function') {
      try {
        window.history.replaceState(null, '', '#' + viewId);
      } catch (_e) {
        // Abaikan jika environment memblokir history API
      }
    }

    var mainEl = document.getElementById('mainContent') || document.querySelector('.ff-main');
    if (mainEl && typeof mainEl.scrollTo === 'function') {
      mainEl.scrollTo({ top: 0, behavior: 'auto' });
    } else if (window.scrollTo) {
      window.scrollTo(0, 0);
    }

    return renderViewById(viewId, opts);
  }

  function refreshCurrentView(options) {
    ensureModuleStateDefaults();
    updateNavBadges();
    return renderViewById(normalizeViewId(FF.state.activeView || 'dashboard'), options || {});
  }

  function initRouter(options) {
    ensureModuleStateDefaults();
    var opts = options || {};
    renderSidebar();

    if (document.body.dataset.ffRouterBound !== '1') {
      document.body.dataset.ffRouterBound = '1';

      document.addEventListener('click', function (ev) {
        var el = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
        if (!el) return;
        var action = el.getAttribute('data-action');

        if (action === 'goto-view') {
          var targetView = el.getAttribute('data-view');
          if (targetView) {
            ev.preventDefault();
            navigate(targetView);
          }
        } else if (action === 'sidebar-toggle') {
          ev.preventDefault();
          toggleSidebar();
        } else if (action === 'sidebar-close') {
          ev.preventDefault();
          toggleSidebar(false);
        } else if (el.getAttribute('data-sidebar-close') === '1') {
          toggleSidebar(false);
        }
      });

      var backdrop = getBackdropElement();
      if (backdrop && backdrop.dataset.bound !== '1') {
        backdrop.dataset.bound = '1';
        backdrop.addEventListener('click', function () {
          toggleSidebar(false);
        });
      }

      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && document.body.classList.contains('ff-sidebar-open')) {
          toggleSidebar(false);
        }
      });

      window.addEventListener('hashchange', function () {
        var fromHash = String(window.location.hash || '').replace(/^#/, '').replace(/^view-/i, '').toLowerCase();
        if (fromHash && VIEW_ALIASES[fromHash]) {
          navigate(fromHash, { updateHash: false });
        }
      });
    }

    var initialHash = String(window.location.hash || '').replace(/^#/, '').replace(/^view-/i, '').toLowerCase();
    var startView = opts.initialView
      ? opts.initialView
      : (initialHash && VIEW_ALIASES[initialHash] ? initialHash : 'dashboard');

    return navigate(startView, { updateHash: opts.updateHash !== false });
  }

  /* =========================================================================
   * 4. VIEW: DAFTAR AKUN (FF.renderAccounts)
   * ========================================================================= */

  function getSortedActiveAccounts() {
    return (Array.isArray(FF.state.master_akun) ? FF.state.master_akun : [])
      .filter(isActiveRecord)
      .slice()
      .sort(function (a, b) {
        return Math.abs(toZeroNum(b.Saldo_Saat_Ini)) - Math.abs(toZeroNum(a.Saldo_Saat_Ini));
      });
  }

  function filterAccountsList(activeAccounts, filter) {
    var f = filter || { tipe: 'ALL', q: '' };
    var qLower = String(f.q || '').trim().toLowerCase();
    return activeAccounts.filter(function (acc) {
      if (f.tipe !== 'ALL' && String(acc.Tipe || '') !== f.tipe) return false;
      if (qLower) {
        var hay = (String(acc.Nama_Akun || '') + ' ' + String(acc.Tipe || '') + ' ' + String(acc.ID_Akun || '')).toLowerCase();
        if (hay.indexOf(qLower) === -1) return false;
      }
      return true;
    });
  }

  function computeAccountStats(activeAccounts) {
    var kpi = FF.state.dashboard_kpi || {};
    var sumNonDebt = 0;
    var sumLiability = 0;
    var sumInvest = 0;

    for (var i = 0; i < activeAccounts.length; i++) {
      var acc = activeAccounts[i];
      var bal = toZeroNum(acc.Saldo_Saat_Ini);
      if (isLiabilityAccountType(acc.Tipe)) {
        sumLiability += bal;
      } else {
        sumNonDebt += bal;
        if (isInvestmentAccountType(acc.Tipe)) {
          sumInvest += bal;
        }
      }
    }

    return {
      totalNonDebt: hasFiniteNum(kpi.total_saldo_non_utang) ? Number(kpi.total_saldo_non_utang) : sumNonDebt,
      totalLiability: hasFiniteNum(kpi.total_kewajiban_cc) ? Number(kpi.total_kewajiban_cc) : sumLiability,
      totalInvest: hasFiniteNum(kpi.total_nilai_investasi) ? Number(kpi.total_nilai_investasi) : sumInvest,
      netWorth: hasFiniteNum(kpi.nilai_kekayaan) ? Number(kpi.nilai_kekayaan) : (sumNonDebt + sumLiability)
    };
  }

  function renderAccountsListHtml(filtered) {
    if (filtered.length === 0) {
      return (
        '<div class="ff-empty-state">' +
          '<p>Belum ada akun yang sesuai.</p>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-primary" data-action="new-account">+ Tambah Akun</button>' +
        '</div>'
      );
    }

    var cardsHtml = '<div class="ff-card-grid ff-card-grid-3 ff-mobile-only">';
    var rowsHtml = '';

    for (var i = 0; i < filtered.length; i++) {
      var acc = filtered[i];
      var id = String(acc.ID_Akun || '');
      var bal = toZeroNum(acc.Saldo_Saat_Ini);
      var initBal = toZeroNum(acc.Saldo_Awal);
      var porsi = toZeroNum(acc.Porsi_Pct);
      var isDebt = isLiabilityAccountType(acc.Tipe);
      var isInv = isInvestmentAccountType(acc.Tipe);
      var pillCls = isDebt ? 'ff-pill-cc' : (isInv ? 'ff-pill-income' : 'ff-pill-rutin');
      var barW = Math.max(0, Math.min(100, porsi));

      rowsHtml += (
        '<tr>' +
          '<td>' +
            '<div class="ff-tx-title">' + esc(acc.Nama_Akun || '-') + '</div>' +
            '<div class="ff-tx-sub">ID: ' + esc(id) + '</div>' +
          '</td>' +
          '<td><span class="ff-pill ' + pillCls + '">' + esc(acc.Tipe || '-') + '</span></td>' +
          '<td class="ff-text-right">' + esc(fmtRp(initBal)) + '</td>' +
          '<td class="ff-text-right">' +
            '<strong class="' + (isDebt && bal !== 0 ? 'ff-amt-expense' : (bal < 0 ? 'ff-amt-expense' : '')) + '">' + esc(fmtRp(bal)) + '</strong>' +
          '</td>' +
          '<td style="min-width:130px;">' +
            '<div class="ff-inline-pct">' +
              '<div class="ff-progress-track ff-progress-thin"><div class="ff-progress-fill" style="width:' + barW.toFixed(1) + '%"></div></div>' +
              '<span>' + esc(fmtPct(porsi, { decimals: 1, showPlus: false })) + '</span>' +
            '</div>' +
          '</td>' +
          '<td class="ff-text-right ff-no-print">' +
            '<div class="ff-action-group">' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="transfer-from-account" data-id="' + esc(id) + '">Transfer</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="adjust-balance" data-id="' + esc(id) + '">Sesuaikan</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-account" data-id="' + esc(id) + '">Edit</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-account" data-id="' + esc(id) + '">Hapus</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );

      cardsHtml += (
        '<article class="ff-entity-card">' +
          '<div class="ff-entity-head">' +
            '<div>' +
              '<div class="ff-item-title">' + esc(acc.Nama_Akun || '-') + '</div>' +
              '<div class="ff-item-sub">ID: ' + esc(id) + ' · Awal: ' + esc(fmtRp(initBal)) + '</div>' +
            '</div>' +
            '<span class="ff-pill ' + pillCls + '">' + esc(acc.Tipe || '-') + '</span>' +
          '</div>' +
          '<div class="ff-entity-big-val ' + (isDebt && bal !== 0 ? 'ff-amt-expense' : (bal < 0 ? 'ff-amt-expense' : '')) + '">' +
            esc(fmtRp(bal)) +
          '</div>' +
          '<div class="ff-progress-track ff-progress-thin">' +
            '<div class="ff-progress-fill" style="width:' + barW.toFixed(1) + '%"></div>' +
          '</div>' +
          '<div class="ff-goal-meta">' +
            '<span>Porsi Aset/Kewajiban</span>' +
            '<strong>' + esc(fmtPct(porsi, { decimals: 1, showPlus: false })) + '</strong>' +
          '</div>' +
          '<div class="ff-entity-actions ff-no-print">' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="transfer-from-account" data-id="' + esc(id) + '">Transfer</button>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="adjust-balance" data-id="' + esc(id) + '">Sesuaikan</button>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-account" data-id="' + esc(id) + '">Edit</button>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-account" data-id="' + esc(id) + '">Hapus</button>' +
          '</div>' +
        '</article>'
      );
    }

    cardsHtml += '</div>';

    return (
      '<div class="ff-table-wrap ff-desktop-only">' +
        '<table class="ff-table">' +
          '<thead>' +
            '<tr>' +
              '<th>Akun</th>' +
              '<th>Tipe</th>' +
              '<th class="ff-text-right">Saldo Awal</th>' +
              '<th class="ff-text-right">Saldo Saat Ini</th>' +
              '<th>Porsi</th>' +
              '<th class="ff-text-right ff-no-print">Aksi</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +
      cardsHtml
    );
  }

  function renderAccounts(containerArg) {
    ensureModuleStateDefaults();
    var container = getContainer(containerArg, 'view-accounts');
    if (!container) return;

    var activeAccounts = getSortedActiveAccounts();
    var typeMap = {};
    for (var i = 0; i < activeAccounts.length; i++) {
      var t = String(activeAccounts[i].Tipe || '').trim();
      if (t) typeMap[t] = true;
    }
    var types = Object.keys(typeMap).sort();
    var filter = FF.state.accountsFilter;
    var filtered = filterAccountsList(activeAccounts, filter);
    var stats = computeAccountStats(activeAccounts);

    var pillHtml = '<button type="button" class="ff-filter-pill' + (filter.tipe === 'ALL' ? ' is-active' : '') + '" data-action="accounts-filter-tipe" data-tipe="ALL">Semua (' + activeAccounts.length + ')</button>';
    for (var j = 0; j < types.length; j++) {
      var tp = types[j];
      pillHtml += '<button type="button" class="ff-filter-pill' + (filter.tipe === tp ? ' is-active' : '') + '" data-action="accounts-filter-tipe" data-tipe="' + esc(tp) + '">' + esc(tp) + '</button>';
    }

    container.innerHTML = (
      '<section class="ff-view-header">' +
        '<div>' +
          '<h2 class="ff-view-title">Daftar Akun</h2>' +
          '<p class="ff-view-sub">' + esc(activeAccounts.length) + ' akun aktif · Saldo dihitung dari Saldo_Saat_Ini</p>' +
        '</div>' +
        '<div class="ff-header-actions ff-no-print">' +
          '<button type="button" class="ff-btn ff-btn-outline" data-action="new-transfer">⇄ Transfer Dana</button>' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="new-account">+ Tambah Akun</button>' +
        '</div>' +
      '</section>' +

      '<div class="ff-kpi-grid ff-kpi-grid-4">' +
        '<article class="ff-kpi-card ff-kpi-primary">' +
          '<div class="ff-kpi-label">Nilai Kekayaan Bersih</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(stats.netWorth)) + '</div>' +
          '<div class="ff-kpi-sub">Total aset dikurangi kewajiban CC</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Saldo Non-Utang</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(stats.totalNonDebt)) + '</div>' +
          '<div class="ff-kpi-sub">Kas, rekening &amp; dompet aktif</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Nilai Investasi</div>' +
          '<div class="ff-kpi-val ff-amt-income">' + esc(fmtRp(stats.totalInvest)) + '</div>' +
          '<div class="ff-kpi-sub">Portofolio investasi aktif</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Kewajiban CC / PayLater</div>' +
          '<div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(stats.totalLiability)) + '</div>' +
          '<div class="ff-kpi-sub">Saldo terutang berjalan</div>' +
        '</article>' +
      '</div>' +

      '<div class="ff-card ff-filter-card ff-no-print">' +
        '<div class="ff-filter-row">' +
          '<input type="search" id="accountsSearchInput" class="ff-input" placeholder="Cari nama akun, tipe, atau ID..." value="' + esc(filter.q || '') + '">' +
        '</div>' +
        '<div class="ff-pill-group" role="group" aria-label="Filter tipe akun">' + pillHtml + '</div>' +
      '</div>' +

      '<article class="ff-card" id="accountsListMount">' +
        renderAccountsListHtml(filtered) +
      '</article>'
    );

    bindAccountsEvents(container);
  }

  function bindAccountsEvents(container) {
    if (!container || container.dataset.accountsBound === '1') return;
    container.dataset.accountsBound = '1';

    container.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action="accounts-filter-tipe"]') : null;
      if (!btn || !container.contains(btn)) return;
      FF.state.accountsFilter.tipe = btn.getAttribute('data-tipe') || 'ALL';
      renderAccounts(container);
    });

    container.addEventListener('input', function (ev) {
      if (!ev.target || ev.target.id !== 'accountsSearchInput') return;
      FF.state.accountsFilter.q = ev.target.value;
      var filtered = filterAccountsList(getSortedActiveAccounts(), FF.state.accountsFilter);
      var mount = container.querySelector('#accountsListMount');
      if (mount) mount.innerHTML = renderAccountsListHtml(filtered);
    });
  }

  /* =========================================================================
   * 5. VIEW: TARGET TABUNGAN (FF.renderGoals)
   * ========================================================================= */

  function calcGoalMonthlyPlan(goal) {
    var raw = String(goal.Tenggat_Bulan_Tahun || '').trim();
    var m = raw.match(/^(\d{4})-(\d{2})/);
    if (!m) {
      var alt = raw.match(/^(\d{2})\/(\d{4})$/);
      if (alt) {
        m = [raw, alt[2], alt[1]];
      }
    }
    if (!m) return null;
    var targetYear = parseInt(m[1], 10);
    var targetMonth = parseInt(m[2], 10);
    var nowYm = todayWita().slice(0, 7).split('-');
    var diff = (targetYear - parseInt(nowYm[0], 10)) * 12 + (targetMonth - parseInt(nowYm[1], 10));
    var remaining = Math.max(0, toZeroNum(goal.Nominal_Target) - toZeroNum(goal.Nominal_Terkumpul));
    if (remaining <= 0) return { monthsLeft: diff, monthlyNeed: 0, isPast: diff < 0 };
    if (diff < 0) return { monthsLeft: diff, monthlyNeed: remaining, isPast: true };
    var divisor = Math.max(1, diff + 1);
    return { monthsLeft: diff, monthlyNeed: remaining / divisor, isPast: false };
  }

  function countGoalMutations(idGoal) {
    var list = Array.isArray(FF.state.log_mutasi_goal) ? FF.state.log_mutasi_goal : [];
    var count = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && isActiveRecord(list[i]) && String(list[i].ID_Goal || '') === String(idGoal)) {
        count++;
      }
    }
    return count;
  }

  function renderGoals(containerArg) {
    ensureModuleStateDefaults();
    var container = getContainer(containerArg, 'view-goals');
    if (!container) return;

    var activeGoals = (Array.isArray(FF.state.goals_tabungan) ? FF.state.goals_tabungan : [])
      .filter(isActiveRecord);

    var totalTarget = 0;
    var totalCollected = 0;
    var achievedCount = 0;
    for (var i = 0; i < activeGoals.length; i++) {
      var g = activeGoals[i];
      var tgt = Math.max(0, toZeroNum(g.Nominal_Target));
      var col = Math.max(0, toZeroNum(g.Nominal_Terkumpul));
      var pct = hasFiniteNum(g.Progres_Pct)
        ? Number(g.Progres_Pct)
        : (tgt > 0 ? (col / tgt) * 100 : 0);
      totalTarget += tgt;
      totalCollected += col;
      if (pct >= 100 || (tgt > 0 && col >= tgt)) achievedCount++;
    }
    var overallPct = totalTarget > 0 ? (totalCollected / totalTarget) * 100 : 0;

    var filterStatus = FF.state.goalsFilter.status || 'ALL';
    var filtered = activeGoals.filter(function (g) {
      var tgt = Math.max(0, toZeroNum(g.Nominal_Target));
      var col = Math.max(0, toZeroNum(g.Nominal_Terkumpul));
      var pct = hasFiniteNum(g.Progres_Pct)
        ? Number(g.Progres_Pct)
        : (tgt > 0 ? (col / tgt) * 100 : 0);
      var isDone = pct >= 100 || (tgt > 0 && col >= tgt);
      if (filterStatus === 'DONE') return isDone;
      if (filterStatus === 'PROGRESS') return !isDone;
      return true;
    });

    var bodyHtml = '';
    if (filtered.length === 0) {
      bodyHtml = (
        '<div class="ff-card ff-empty-state">' +
          '<p>' + (activeGoals.length === 0 ? 'Belum ada target aktif' : 'Tidak ada target pada filter ini.') + '</p>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-primary" data-action="new-goal">+ Buat Target</button>' +
        '</div>'
      );
    } else {
      bodyHtml = '<div class="ff-card-grid ff-card-grid-2">';
      for (var j = 0; j < filtered.length; j++) {
        var goal = filtered[j];
        var gId = String(goal.ID_Goal || '');
        var gTarget = Math.max(0, toZeroNum(goal.Nominal_Target));
        var gCol = Math.max(0, toZeroNum(goal.Nominal_Terkumpul));
        var gPct = hasFiniteNum(goal.Progres_Pct)
          ? Number(goal.Progres_Pct)
          : (gTarget > 0 ? (gCol / gTarget) * 100 : 0);
        var gBar = Math.max(0, Math.min(100, gPct));
        var gRemain = Math.max(0, gTarget - gCol);
        var isDone = gPct >= 100 || (gTarget > 0 && gCol >= gTarget);
        var plan = calcGoalMonthlyPlan(goal);
        var mutCount = countGoalMutations(gId);

        var planHtml = '';
        if (isDone) {
          planHtml = (plan && plan.isPast)
            ? '<span class="ff-badge ff-badge-paid">Tercapai!</span> <span class="ff-badge ff-badge-pending">Lewat tenggat · Masih ACTIVE</span>'
            : '<span class="ff-badge ff-badge-paid">Tercapai!</span>';
        } else if (plan) {
          if (plan.isPast) {
            planHtml = '<span class="ff-badge ff-due-badge ff-tone-danger is-overdue">Lewat tenggat · Kurang ' + esc(fmtRp(gRemain)) + '</span>';
          } else {
            planHtml = '<span class="ff-item-sub">Saran setor: <strong>' + esc(fmtRp(plan.monthlyNeed)) + '/bln</strong> (' + esc(Math.max(1, plan.monthsLeft + 1)) + ' bln lagi)</span>';
          }
        }

        bodyHtml += (
          '<article class="ff-card ff-goal-card">' +
            '<div class="ff-entity-head">' +
              '<div>' +
                '<h3 class="ff-card-title">' + esc(goal.Nama_Goal || '-') + '</h3>' +
                '<div class="ff-item-sub">' +
                  'Tenggat: ' + esc(fmtGoalDeadline(goal.Tenggat_Bulan_Tahun)) +
                  (goal.ID_Akun_Terkait ? ' · Akun: ' + esc(getAccountName(goal.ID_Akun_Terkait)) : '') +
                  (mutCount > 0 ? ' · ' + esc(mutCount) + ' mutasi' : '') +
                '</div>' +
              '</div>' +
              '<button type="button" class="ff-btn ff-btn-sm ff-btn-icon ff-btn-primary" data-action="goal-add" data-id="' + esc(gId) + '" title="Tambah dana target" aria-label="Tambah dana ' + esc(goal.Nama_Goal || 'target') + '">+</button>' +
            '</div>' +

            '<div class="ff-goal-amounts">' +
              '<strong class="ff-goal-collected">' + esc(fmtRp(gCol)) + '</strong>' +
              '<span class="ff-muted"> dari ' + esc(fmtRp(gTarget)) + '</span>' +
            '</div>' +

            '<div class="ff-progress-track">' +
              '<div class="ff-progress-fill' + (isDone ? ' is-done' : '') + '" style="width:' + gBar.toFixed(1) + '%"></div>' +
            '</div>' +

            '<div class="ff-goal-meta">' +
              '<span>' + (isDone ? 'Target terpenuhi' : 'Sisa: ' + esc(fmtRp(gRemain))) + '</span>' +
              '<strong>' + esc(fmtPct(gPct, { decimals: 1, showPlus: false })) + '</strong>' +
            '</div>' +

            '<div class="ff-goal-plan-row">' + planHtml + '</div>' +

            '<div class="ff-entity-actions ff-no-print">' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-primary" data-action="goal-add" data-id="' + esc(gId) + '">+ Tambah Dana</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="goal-withdraw" data-id="' + esc(gId) + '">Tarik</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-goal" data-id="' + esc(gId) + '">Edit</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-goal" data-id="' + esc(gId) + '">Hapus</button>' +
            '</div>' +
          '</article>'
        );
      }
      bodyHtml += '</div>';
    }

    container.innerHTML = (
      '<section class="ff-view-header">' +
        '<div>' +
          '<h2 class="ff-view-title">Target Tabungan</h2>' +
          '<p class="ff-view-sub">' + esc(activeGoals.length) + ' target aktif · ' + esc(achievedCount) + ' tercapai</p>' +
        '</div>' +
        '<div class="ff-header-actions ff-no-print">' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="new-goal">+ Buat Target</button>' +
        '</div>' +
      '</section>' +

      '<div class="ff-kpi-grid ff-kpi-grid-3">' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Terkumpul</div>' +
          '<div class="ff-kpi-val ff-amt-income">' + esc(fmtRp(totalCollected)) + '</div>' +
          '<div class="ff-kpi-sub">Dari seluruh target aktif</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Target</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(totalTarget)) + '</div>' +
          '<div class="ff-kpi-sub">Kekurangan: ' + esc(fmtRp(Math.max(0, totalTarget - totalCollected))) + '</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Progres Gabungan</div>' +
          '<div class="ff-kpi-val">' + esc(fmtPct(overallPct, { decimals: 1, showPlus: false })) + '</div>' +
          '<div class="ff-kpi-sub">' + esc(achievedCount) + ' dari ' + esc(activeGoals.length) + ' target tercapai</div>' +
        '</article>' +
      '</div>' +

      '<div class="ff-card ff-filter-card ff-no-print">' +
        '<div class="ff-pill-group" role="group" aria-label="Filter status target">' +
          '<button type="button" class="ff-filter-pill' + (filterStatus === 'ALL' ? ' is-active' : '') + '" data-action="goals-filter-status" data-status="ALL">Semua (' + activeGoals.length + ')</button>' +
          '<button type="button" class="ff-filter-pill' + (filterStatus === 'PROGRESS' ? ' is-active' : '') + '" data-action="goals-filter-status" data-status="PROGRESS">Berjalan (' + (activeGoals.length - achievedCount) + ')</button>' +
          '<button type="button" class="ff-filter-pill' + (filterStatus === 'DONE' ? ' is-active' : '') + '" data-action="goals-filter-status" data-status="DONE">Tercapai (' + achievedCount + ')</button>' +
        '</div>' +
      '</div>' +

      bodyHtml
    );

    bindGoalsEvents(container);
  }

  function bindGoalsEvents(container) {
    if (!container || container.dataset.goalsBound === '1') return;
    container.dataset.goalsBound = '1';

    container.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action="goals-filter-status"]') : null;
      if (!btn || !container.contains(btn)) return;
      FF.state.goalsFilter.status = btn.getAttribute('data-status') || 'ALL';
      renderGoals(container);
    });
  }

  /* =========================================================================
   * 6. VIEW: TAGIHAN RUTIN (FF.renderBills)
   * ========================================================================= */

  function renderBillsDueBadgeHtml(bill) {
    if (!bill || isBillPaid(bill)) {
      return '';
    }
    if (typeof FF.formatDueBadge === 'function') {
      var due = FF.formatDueBadge(bill);
      if (!due || !due.show) return '';
      var isOverdue = toNum(due.sisaHari, toNum(bill.Sisa_Hari, 0)) < 0;
      var tone = due.tone || (isOverdue ? 'danger' : 'warning');
      var cls = String(due.cls || '').trim();
      return (
        '<span class="ff-badge ff-due-badge ff-tone-' + esc(tone) +
        (isOverdue ? ' is-overdue' : '') +
        (cls ? ' ' + esc(cls) : '') + '">' +
          esc(due.text) +
        '</span>'
      );
    }
    if (!hasFiniteNum(bill.Sisa_Hari)) return '';
    var d = Math.round(Number(bill.Sisa_Hari));
    var fTone = d < 0 ? 'danger' : (d <= 3 ? 'warning' : 'neutral');
    var fText = d < 0 ? ('Terlambat ' + Math.abs(d) + ' hr') : (d === 0 ? 'Jatuh tempo hari ini' : ('H-' + d));
    return (
      '<span class="ff-badge ff-due-badge ff-tone-' + fTone + (d < 0 ? ' is-overdue' : '') + '">' +
        esc(fText) +
      '</span>'
    );
  }

  function renderBills(containerArg) {
    ensureModuleStateDefaults();
    var container = getContainer(containerArg, 'view-bills');
    if (!container) return;

    var activeBills = (Array.isArray(FF.state.tagihan_rutin) ? FF.state.tagihan_rutin : [])
      .filter(isActiveRecord)
      .slice();

    // Hitung fallback HANYA dari tagihan_rutin pending (tidak menjumlahkan ulang kewajiban CC).
    var sumCcPending = 0;
    var sumRutinPending = 0;
    var paidCount = 0;
    var pendingCount = 0;
    for (var i = 0; i < activeBills.length; i++) {
      var b = activeBills[i];
      if (isBillPaid(b)) {
        paidCount++;
      } else {
        pendingCount++;
        if (b.Jenis === 'CC_PayLater') {
          sumCcPending += Math.abs(toZeroNum(b.Nominal));
        } else {
          sumRutinPending += Math.abs(toZeroNum(b.Nominal));
        }
      }
    }

    var kpi = FF.state.dashboard_kpi || {};
    var totalCcPending = hasFiniteNum(kpi.total_tagihan_cc_pending) ? Number(kpi.total_tagihan_cc_pending) : sumCcPending;
    var totalRutinPending = hasFiniteNum(kpi.total_tagihan_rutin_pending) ? Number(kpi.total_tagihan_rutin_pending) : sumRutinPending;
    var totalPending = hasFiniteNum(kpi.total_tagihan_pending) ? Number(kpi.total_tagihan_pending) : (totalCcPending + totalRutinPending);

    activeBills.sort(function (a, b) {
      var ap = isBillPaid(a) ? 1 : 0;
      var bp = isBillPaid(b) ? 1 : 0;
      if (ap !== bp) return ap - bp;
      return toNum(a.Sisa_Hari, 999) - toNum(b.Sisa_Hari, 999);
    });

    var filter = FF.state.billsFilter;
    var filtered = activeBills.filter(function (bill) {
      if (filter.status === 'Pending' && isBillPaid(bill)) return false;
      if (filter.status === 'Paid' && !isBillPaid(bill)) return false;
      if (filter.jenis !== 'ALL' && bill.Jenis !== filter.jenis) return false;
      return true;
    });

    var listHtml = '';
    if (filtered.length === 0) {
      listHtml = (
        '<div class="ff-empty-state">' +
          '<p>Tidak ada tagihan</p>' +
          (activeBills.length > 0
            ? '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="bills-reset-filter">Reset Filter</button>'
            : '<button type="button" class="ff-btn ff-btn-sm ff-btn-primary" data-action="new-bill">+ Tambah Tagihan</button>') +
        '</div>'
      );
    } else {
      var rowsHtml = '';
      var cardsHtml = '<div class="ff-card-grid ff-card-grid-2 ff-mobile-only">';

      for (var j = 0; j < filtered.length; j++) {
        var bill = filtered[j];
        var bId = String(bill.ID_Tagihan || '');
        var isPaid = isBillPaid(bill);
        var jenisLabel = bill.Jenis === 'CC_PayLater' ? 'CC/PayLater' : 'Rutin';
        var jenisCls = bill.Jenis === 'CC_PayLater' ? 'ff-pill-cc' : 'ff-pill-rutin';
        var dueBadge = renderBillsDueBadgeHtml(bill);

        rowsHtml += (
          '<tr class="' + (isPaid ? 'ff-row-paid' : '') + '">' +
            '<td>' +
              '<div class="ff-tx-title">' + esc(bill.Nama_Tagihan || '-') + ' ' + dueBadge + '</div>' +
              '<div class="ff-tx-sub">' +
                'Jatuh tempo: ' + esc(fmtDueDateText(bill.Tgl_Jatuh_Tempo)) +
                (bill.Frekuensi ? ' · ' + esc(bill.Frekuensi) : '') +
              '</div>' +
            '</td>' +
            '<td><span class="ff-pill ' + jenisCls + '">' + esc(jenisLabel) + '</span></td>' +
            '<td>' + esc(bill.ID_Akun_Default ? getAccountName(bill.ID_Akun_Default) : '-') + '</td>' +
            '<td>' + (bill.Periode_Terakhir_Bayar ? esc(fmtMonthLabel(bill.Periode_Terakhir_Bayar, true)) : '-') + '</td>' +
            '<td class="ff-text-right"><strong>' + esc(fmtRp(bill.Nominal)) + '</strong></td>' +
            '<td>' +
              (isPaid
                ? '<span class="ff-badge ff-badge-paid">Paid · Lunas</span>'
                : '<span class="ff-badge ff-badge-pending">Pending</span>') +
            '</td>' +
            '<td class="ff-text-right ff-no-print">' +
              '<div class="ff-action-group">' +
                (isPaid
                  ? '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="toggle-bill-paid" data-id="' + esc(bId) + '">Buka</button>'
                  : '<button type="button" class="ff-btn ff-btn-xs ff-btn-primary" data-action="pay-bill" data-id="' + esc(bId) + '">Bayar</button>') +
                '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-bill" data-id="' + esc(bId) + '">Edit</button>' +
                '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-bill" data-id="' + esc(bId) + '">Hapus</button>' +
              '</div>' +
            '</td>' +
          '</tr>'
        );

        cardsHtml += (
          '<article class="ff-entity-card' + (isPaid ? ' is-paid' : '') + '">' +
            '<div class="ff-entity-head">' +
              '<div>' +
                '<div class="ff-item-title">' + esc(bill.Nama_Tagihan || '-') + '</div>' +
                '<div class="ff-item-sub">' + esc(fmtDueDateText(bill.Tgl_Jatuh_Tempo)) + (bill.Frekuensi ? ' · ' + esc(bill.Frekuensi) : '') + '</div>' +
              '</div>' +
              '<span class="ff-pill ' + jenisCls + '">' + esc(jenisLabel) + '</span>' +
            '</div>' +
            '<div class="ff-badge-row">' +
              (isPaid ? '<span class="ff-badge ff-badge-paid">Paid · Lunas</span>' : '<span class="ff-badge ff-badge-pending">Pending</span>') +
              dueBadge +
            '</div>' +
            '<div class="ff-entity-big-val">' + esc(fmtRp(bill.Nominal)) + '</div>' +
            '<div class="ff-item-sub">' +
              'Akun default: ' + esc(bill.ID_Akun_Default ? getAccountName(bill.ID_Akun_Default) : '-') +
              (bill.Periode_Terakhir_Bayar ? ' · Terakhir bayar: ' + esc(fmtMonthLabel(bill.Periode_Terakhir_Bayar, true)) : '') +
            '</div>' +
            '<div class="ff-entity-actions ff-no-print">' +
              (isPaid
                ? '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="toggle-bill-paid" data-id="' + esc(bId) + '">Buka</button>'
                : '<button type="button" class="ff-btn ff-btn-xs ff-btn-primary" data-action="pay-bill" data-id="' + esc(bId) + '">Bayar</button>') +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-bill" data-id="' + esc(bId) + '">Edit</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-bill" data-id="' + esc(bId) + '">Hapus</button>' +
            '</div>' +
          '</article>'
        );
      }

      cardsHtml += '</div>';

      listHtml = (
        '<div class="ff-table-wrap ff-desktop-only">' +
          '<table class="ff-table">' +
            '<thead>' +
              '<tr>' +
                '<th>Tagihan &amp; Jatuh Tempo</th>' +
                '<th>Jenis</th>' +
                '<th>Akun Default</th>' +
                '<th>Bayar Terakhir</th>' +
                '<th class="ff-text-right">Nominal</th>' +
                '<th>Status</th>' +
                '<th class="ff-text-right ff-no-print">Aksi</th>' +
              '</tr>' +
            '</thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
        cardsHtml
      );
    }

    container.innerHTML = (
      '<section class="ff-view-header">' +
        '<div>' +
          '<h2 class="ff-view-title">Tagihan Rutin</h2>' +
          '<p class="ff-view-sub">' + esc(pendingCount) + ' belum bayar · ' + esc(paidCount) + ' lunas</p>' +
        '</div>' +
        '<div class="ff-header-actions ff-no-print">' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="new-bill">+ Tambah Tagihan</button>' +
        '</div>' +
      '</section>' +

      '<div class="ff-kpi-grid ff-kpi-grid-4">' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Pending</div>' +
          '<div class="ff-kpi-val ' + (totalPending <= 0 ? 'ff-amt-income' : 'ff-amt-warning') + '">' + esc(fmtRp(totalPending)) + '</div>' +
          '<div class="ff-kpi-sub">' + (totalPending <= 0 ? 'Semua tagihan lunas!' : esc(pendingCount) + ' tagihan menunggu bayar') + '</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">CC / PayLater Pending</div>' +
          '<div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(totalCcPending)) + '</div>' +
          '<div class="ff-kpi-sub">Jenis: CC_PayLater</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Tagihan Rutin Pending</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(totalRutinPending)) + '</div>' +
          '<div class="ff-kpi-sub">Jenis: Rutin</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Status Lunas</div>' +
          '<div class="ff-kpi-val ff-amt-income">' + esc(paidCount) + '</div>' +
          '<div class="ff-kpi-sub">Dari ' + esc(activeBills.length) + ' tagihan aktif</div>' +
        '</article>' +
      '</div>' +

      '<div class="ff-card ff-filter-card ff-no-print">' +
        '<div class="ff-filter-split">' +
          '<div class="ff-pill-group" role="group" aria-label="Filter status bayar">' +
            '<button type="button" class="ff-filter-pill' + (filter.status === 'ALL' ? ' is-active' : '') + '" data-action="bills-filter-status" data-status="ALL">Semua</button>' +
            '<button type="button" class="ff-filter-pill' + (filter.status === 'Pending' ? ' is-active' : '') + '" data-action="bills-filter-status" data-status="Pending">Pending (' + pendingCount + ')</button>' +
            '<button type="button" class="ff-filter-pill' + (filter.status === 'Paid' ? ' is-active' : '') + '" data-action="bills-filter-status" data-status="Paid">Lunas (' + paidCount + ')</button>' +
          '</div>' +
          '<div class="ff-pill-group" role="group" aria-label="Filter jenis tagihan">' +
            '<button type="button" class="ff-filter-pill' + (filter.jenis === 'ALL' ? ' is-active' : '') + '" data-action="bills-filter-jenis" data-jenis="ALL">Semua Jenis</button>' +
            '<button type="button" class="ff-filter-pill' + (filter.jenis === 'CC_PayLater' ? ' is-active' : '') + '" data-action="bills-filter-jenis" data-jenis="CC_PayLater">CC/PayLater</button>' +
            '<button type="button" class="ff-filter-pill' + (filter.jenis === 'Rutin' ? ' is-active' : '') + '" data-action="bills-filter-jenis" data-jenis="Rutin">Rutin</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<article class="ff-card">' + listHtml + '</article>'
    );

    bindBillsEvents(container);
  }

  function bindBillsEvents(container) {
    if (!container || container.dataset.billsBound === '1') return;
    container.dataset.billsBound = '1';

    container.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');
      if (action === 'bills-filter-status') {
        FF.state.billsFilter.status = btn.getAttribute('data-status') || 'ALL';
        renderBills(container);
      } else if (action === 'bills-filter-jenis') {
        FF.state.billsFilter.jenis = btn.getAttribute('data-jenis') || 'ALL';
        renderBills(container);
      } else if (action === 'bills-reset-filter') {
        FF.state.billsFilter = { status: 'ALL', jenis: 'ALL' };
        renderBills(container);
      }
    });
  }

  /* =========================================================================
   * 7. VIEW: PORTOFOLIO INVESTASI (FF.renderInvestments)
   * ========================================================================= */

  function normalizeInvestmentRow(raw) {
    var unit = toZeroNum(raw.Unit);
    var avgBuy = toZeroNum(raw.Harga_Beli_Rata);
    var curPrice = toZeroNum(raw.Harga_Sekarang);
    var modal = hasFiniteNum(raw.Modal_Beli) ? Number(raw.Modal_Beli) : (unit * avgBuy);
    var value = hasFiniteNum(raw.Nilai_Saat_Ini) ? Number(raw.Nilai_Saat_Ini) : (unit * curPrice);
    var gain = hasFiniteNum(raw.Gain_Loss) ? Number(raw.Gain_Loss) : (value - modal);
    var gainPct = hasFiniteNum(raw.Gain_Loss_Pct)
      ? Number(raw.Gain_Loss_Pct)
      : (modal > 0 ? (gain / modal) * 100 : 0);
    return {
      ID_Aset: String(raw.ID_Aset || ''),
      Nama_Aset: String(raw.Nama_Aset || '-'),
      Jenis: String(raw.Jenis || 'Lainnya'),
      Unit: unit,
      Harga_Beli_Rata: avgBuy,
      Harga_Sekarang: curPrice,
      Status: String(raw.Status || 'ACTIVE').trim() || 'ACTIVE',
      Modal_Beli: modal,
      Nilai_Saat_Ini: value,
      Gain_Loss: gain,
      Gain_Loss_Pct: gainPct
    };
  }

  function getSortedActiveInvestments() {
    return (Array.isArray(FF.state.portofolio_investasi) ? FF.state.portofolio_investasi : [])
      .filter(isActiveRecord)
      .map(normalizeInvestmentRow)
      .sort(function (a, b) {
        return b.Nilai_Saat_Ini - a.Nilai_Saat_Ini;
      });
  }

  function filterInvestmentsList(activeAssets, filter) {
    var f = filter || { jenis: 'ALL', q: '' };
    var qLower = String(f.q || '').trim().toLowerCase();
    return activeAssets.filter(function (item) {
      if (f.jenis !== 'ALL' && item.Jenis !== f.jenis) return false;
      if (qLower) {
        var hay = (item.Nama_Aset + ' ' + item.Jenis + ' ' + item.ID_Aset).toLowerCase();
        if (hay.indexOf(qLower) === -1) return false;
      }
      return true;
    });
  }

  function renderInvestAllocChart(canvasId, groups) {
    destroyChart('investAllocChart');
    var canvas = document.getElementById(canvasId);
    if (!canvas || typeof window.Chart === 'undefined' || !groups.length) return;
    var ctx = canvas.getContext('2d');
    var dark = isDarkTheme();
    FF.charts.investAllocChart = new window.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: groups.map(function (g) { return g.jenis; }),
        datasets: [{
          data: groups.map(function (g) { return g.value; }),
          backgroundColor: groups.map(function (g) { return g.color; }),
          borderWidth: 2,
          borderColor: dark ? '#1e293b' : '#ffffff',
          hoverOffset: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (context) {
                var g = groups[context.dataIndex];
                var p = g ? fmtPct(g.pct, { decimals: 1, showPlus: false }) : '';
                return context.label + ': ' + fmtRp(context.parsed) + (p ? ' (' + p + ')' : '');
              }
            }
          }
        }
      }
    });
  }

  function renderInvestmentsListHtml(filtered, totalCount) {
    if (filtered.length === 0) {
      var emptyMsg = totalCount === 0
        ? 'Belum ada aset investasi tercatat di portofolio.'
        : 'Belum ada aset investasi yang cocok dengan filter.';
      return (
        '<div class="ff-empty-state">' +
          '<p>' + esc(emptyMsg) + '</p>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-primary" data-action="new-invest">+ Tambah Aset</button>' +
        '</div>'
      );
    }

    var rowsHtml = '';
    var cardsHtml = '<div class="ff-card-grid ff-card-grid-2 ff-mobile-only">';

    for (var i = 0; i < filtered.length; i++) {
      var a = filtered[i];
      var gainCls = a.Gain_Loss >= 0 ? 'ff-amt-income' : 'ff-amt-expense';
      var gainSign = a.Gain_Loss > 0 ? '+' : '';

      rowsHtml += (
        '<tr>' +
          '<td>' +
            '<div class="ff-tx-title">' + esc(a.Nama_Aset) + '</div>' +
            '<div class="ff-tx-sub">ID: ' + esc(a.ID_Aset) + '</div>' +
          '</td>' +
          '<td><span class="ff-pill ff-pill-rutin">' + esc(a.Jenis) + '</span></td>' +
          '<td class="ff-text-right">' + esc(fmtUnit(a.Unit)) + '</td>' +
          '<td class="ff-text-right">' + esc(fmtRp(a.Harga_Beli_Rata)) + '</td>' +
          '<td class="ff-text-right">' + esc(fmtRp(a.Harga_Sekarang)) + '</td>' +
          '<td class="ff-text-right">' + esc(fmtRp(a.Modal_Beli)) + '</td>' +
          '<td class="ff-text-right"><strong>' + esc(fmtRp(a.Nilai_Saat_Ini)) + '</strong></td>' +
          '<td class="ff-text-right">' +
            '<div class="' + gainCls + '"><strong>' + esc(gainSign + fmtRp(a.Gain_Loss)) + '</strong></div>' +
            '<div class="ff-tx-sub ' + gainCls + '">' + esc(fmtPct(a.Gain_Loss_Pct, { decimals: 2, showPlus: true })) + '</div>' +
          '</td>' +
          '<td class="ff-text-right ff-no-print">' +
            '<div class="ff-action-group">' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="update-invest-price" data-id="' + esc(a.ID_Aset) + '">Harga</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-invest" data-id="' + esc(a.ID_Aset) + '">Edit</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-invest" data-id="' + esc(a.ID_Aset) + '">Hapus</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );

      cardsHtml += (
        '<article class="ff-entity-card">' +
          '<div class="ff-entity-head">' +
            '<div>' +
              '<div class="ff-item-title">' + esc(a.Nama_Aset) + '</div>' +
              '<div class="ff-item-sub">Unit: ' + esc(fmtUnit(a.Unit)) + ' · Avg: ' + esc(fmtRp(a.Harga_Beli_Rata)) + '</div>' +
            '</div>' +
            '<span class="ff-pill ff-pill-rutin">' + esc(a.Jenis) + '</span>' +
          '</div>' +
          '<div class="ff-entity-big-val">' + esc(fmtRp(a.Nilai_Saat_Ini)) + '</div>' +
          '<div class="ff-goal-meta">' +
            '<span>Modal: ' + esc(fmtRp(a.Modal_Beli)) + ' · Skrg: ' + esc(fmtRp(a.Harga_Sekarang)) + '</span>' +
            '<strong class="' + gainCls + '">' + esc(fmtPct(a.Gain_Loss_Pct, { decimals: 2, showPlus: true })) + '</strong>' +
          '</div>' +
          '<div class="ff-item-sub ' + gainCls + '">Gain/Loss: ' + esc(gainSign + fmtRp(a.Gain_Loss)) + '</div>' +
          '<div class="ff-entity-actions ff-no-print">' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="update-invest-price" data-id="' + esc(a.ID_Aset) + '">Update Harga</button>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-invest" data-id="' + esc(a.ID_Aset) + '">Edit</button>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-invest" data-id="' + esc(a.ID_Aset) + '">Hapus</button>' +
          '</div>' +
        '</article>'
      );
    }

    cardsHtml += '</div>';

    return (
      '<div class="ff-table-wrap ff-desktop-only">' +
        '<table class="ff-table">' +
          '<thead>' +
            '<tr>' +
              '<th>Aset</th>' +
              '<th>Jenis</th>' +
              '<th class="ff-text-right">Unit</th>' +
              '<th class="ff-text-right">Harga Beli Rata</th>' +
              '<th class="ff-text-right">Harga Sekarang</th>' +
              '<th class="ff-text-right">Modal Beli</th>' +
              '<th class="ff-text-right">Nilai Saat Ini</th>' +
              '<th class="ff-text-right">Gain / Loss</th>' +
              '<th class="ff-text-right ff-no-print">Aksi</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +
      cardsHtml
    );
  }

  function exportInvestmentsCsv() {
    var assets = getSortedActiveInvestments();
    if (!assets.length) {
      notify('Belum ada aset investasi untuk diekspor.', 'warning');
      return;
    }
    var headers = [
      'ID_Aset', 'Nama_Aset', 'Jenis', 'Unit', 'Harga_Beli_Rata',
      'Harga_Sekarang', 'Modal_Beli', 'Nilai_Saat_Ini', 'Gain_Loss',
      'Gain_Loss_Pct', 'Status'
    ];
    var rows = assets.map(function (a) {
      return [
        a.ID_Aset, a.Nama_Aset, a.Jenis, a.Unit, a.Harga_Beli_Rata,
        a.Harga_Sekarang, a.Modal_Beli, a.Nilai_Saat_Ini, a.Gain_Loss,
        a.Gain_Loss_Pct.toFixed(2), a.Status
      ];
    });
    downloadCsv('launa-finance-pro-investasi-' + todayWita() + '.csv', headers, rows);
    notify('Berhasil mengekspor ' + rows.length + ' aset investasi.', 'success');
  }

  function renderInvestments(containerArg) {
    ensureModuleStateDefaults();
    var container = getContainer(containerArg, 'view-investments');
    if (!container) return;

    var activeAssets = getSortedActiveInvestments();

    var totalValue = 0;
    var totalModal = 0;
    var byType = {};
    for (var i = 0; i < activeAssets.length; i++) {
      var a = activeAssets[i];
      totalValue += a.Nilai_Saat_Ini;
      totalModal += a.Modal_Beli;
      byType[a.Jenis] = (byType[a.Jenis] || 0) + a.Nilai_Saat_Ini;
    }
    var totalGain = totalValue - totalModal;
    var totalGainPct = totalModal > 0 ? (totalGain / totalModal) * 100 : 0;
    var gainCls = totalGain >= 0 ? 'ff-amt-income' : 'ff-amt-expense';

    var typeNames = Object.keys(byType).sort();
    var allocGroups = typeNames.map(function (name, idx) {
      var v = byType[name];
      return {
        jenis: name,
        value: v,
        pct: totalValue > 0 ? (v / totalValue) * 100 : 0,
        color: ASSET_PALETTE[idx % ASSET_PALETTE.length]
      };
    }).sort(function (x, y) { return y.value - x.value; });

    var filter = FF.state.investFilter;
    var filtered = filterInvestmentsList(activeAssets, filter);

    var pillHtml = '<button type="button" class="ff-filter-pill' + (filter.jenis === 'ALL' ? ' is-active' : '') + '" data-action="invest-filter-jenis" data-jenis="ALL">Semua (' + activeAssets.length + ')</button>';
    for (var t = 0; t < typeNames.length; t++) {
      var tn = typeNames[t];
      pillHtml += '<button type="button" class="ff-filter-pill' + (filter.jenis === tn ? ' is-active' : '') + '" data-action="invest-filter-jenis" data-jenis="' + esc(tn) + '">' + esc(tn) + '</button>';
    }

    var allocListHtml = '';
    if (allocGroups.length === 0) {
      allocListHtml = '<div class="ff-empty-state"><p>Belum ada aset investasi aktif.</p></div>';
    } else {
      allocListHtml = '<div class="ff-cat-breakdown-list">';
      for (var k = 0; k < allocGroups.length; k++) {
        var g = allocGroups[k];
        var barW = Math.max(0, Math.min(100, g.pct));
        allocListHtml += (
          '<div class="ff-cat-row">' +
            '<div class="ff-cat-row-head">' +
              '<span class="ff-cat-dot ff-cat-dot-sm" style="background:' + esc(g.color) + '">' + esc(g.jenis.charAt(0).toUpperCase()) + '</span>' +
              '<span class="ff-cat-row-name">' + esc(g.jenis) + '</span>' +
              '<span class="ff-cat-row-pct">' + esc(fmtPct(g.pct, { decimals: 1, showPlus: false })) + '</span>' +
              '<strong class="ff-cat-row-val">' + esc(fmtRp(g.value)) + '</strong>' +
            '</div>' +
            '<div class="ff-progress-track ff-progress-thin">' +
              '<div class="ff-progress-fill" style="width:' + barW.toFixed(1) + '%;background:' + esc(g.color) + '"></div>' +
            '</div>' +
          '</div>'
        );
      }
      allocListHtml += '</div>';
    }

    container.innerHTML = (
      '<section class="ff-view-header">' +
        '<div>' +
          '<h2 class="ff-view-title">Portofolio Investasi</h2>' +
          '<p class="ff-view-sub">' + esc(activeAssets.length) + ' aset aktif · Valuasi berdasarkan Harga_Sekarang</p>' +
        '</div>' +
        '<div class="ff-header-actions ff-no-print">' +
          '<button type="button" class="ff-btn ff-btn-outline" data-action="invest-export-csv">Export CSV</button>' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="new-invest">+ Tambah Aset</button>' +
        '</div>' +
      '</section>' +

      '<div class="ff-kpi-grid ff-kpi-grid-4">' +
        '<article class="ff-kpi-card ff-kpi-primary">' +
          '<div class="ff-kpi-label">Nilai Saat Ini</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(totalValue)) + '</div>' +
          '<div class="ff-kpi-sub">Total valuasi portofolio</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Modal Beli</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(totalModal)) + '</div>' +
          '<div class="ff-kpi-sub">Akumulasi modal pokok</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Gain / Loss</div>' +
          '<div class="ff-kpi-val ' + gainCls + '">' + esc((totalGain > 0 ? '+' : '') + fmtRp(totalGain)) + '</div>' +
          '<div class="ff-kpi-sub">Unrealized P/L</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Return Portofolio</div>' +
          '<div class="ff-kpi-val ' + gainCls + '">' + esc(fmtPct(totalGainPct, { decimals: 2, showPlus: true })) + '</div>' +
          '<div class="ff-kpi-sub">Terhadap total modal beli</div>' +
        '</article>' +
      '</div>' +

      (allocGroups.length > 0
        ? '<article class="ff-card">' +
            '<div class="ff-card-head"><h3 class="ff-card-title">Alokasi per Jenis Aset</h3></div>' +
            '<div class="ff-donut-layout">' +
              '<div class="ff-chart-box ff-donut-box" style="position:relative;height:210px;width:100%;">' +
                '<canvas id="investAllocChart"></canvas>' +
              '</div>' +
              '<div class="ff-donut-list">' + allocListHtml + '</div>' +
            '</div>' +
          '</article>'
        : '') +

      '<div class="ff-card ff-filter-card ff-no-print">' +
        '<div class="ff-filter-row">' +
          '<input type="search" id="investSearchInput" class="ff-input" placeholder="Cari nama aset, jenis, atau ID..." value="' + esc(filter.q || '') + '">' +
        '</div>' +
        '<div class="ff-pill-group" role="group" aria-label="Filter jenis aset">' + pillHtml + '</div>' +
      '</div>' +

      '<article class="ff-card" id="investListMount">' +
        renderInvestmentsListHtml(filtered, activeAssets.length) +
      '</article>'
    );

    bindInvestmentsEvents(container);
    if (allocGroups.length > 0) {
      renderInvestAllocChart('investAllocChart', allocGroups);
    } else {
      destroyChart('investAllocChart');
    }
  }

  function bindInvestmentsEvents(container) {
    if (!container || container.dataset.investBound === '1') return;
    container.dataset.investBound = '1';

    container.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');
      if (action === 'invest-filter-jenis') {
        FF.state.investFilter.jenis = btn.getAttribute('data-jenis') || 'ALL';
        renderInvestments(container);
      } else if (action === 'invest-export-csv') {
        exportInvestmentsCsv();
      }
    });

    container.addEventListener('input', function (ev) {
      if (!ev.target || ev.target.id !== 'investSearchInput') return;
      FF.state.investFilter.q = ev.target.value;
      var allActive = getSortedActiveInvestments();
      var filtered = filterInvestmentsList(allActive, FF.state.investFilter);
      var mount = container.querySelector('#investListMount');
      if (mount) mount.innerHTML = renderInvestmentsListHtml(filtered, allActive.length);
    });
  }

  /* =========================================================================
   * 8. VIEW: BUDGETING & PREDIKSI (FF.renderBudgeting)
   * ========================================================================= */

  function normalizeBudgetRow(raw) {
    var limit = Math.max(0, toZeroNum(raw.Batas_Budget));
    var real = Math.max(0, toZeroNum(raw.Realisasi));
    var sisa = hasFiniteNum(raw.Sisa) ? Number(raw.Sisa) : (limit - real);
    var pct = hasFiniteNum(raw.Persen_Pakai)
      ? Number(raw.Persen_Pakai)
      : (limit > 0 ? (real / limit) * 100 : (real > 0 ? 100 : 0));
    return {
      ID_Budget: String(raw.ID_Budget || ''),
      Bulan_YYYY_MM: String(raw.Bulan_YYYY_MM || ''),
      Nama_Kategori: String(raw.Nama_Kategori || '-'),
      Batas_Budget: limit,
      Realisasi: real,
      Sisa: sisa,
      Persen_Pakai: pct,
      Status: String(raw.Status || 'ACTIVE').trim() || 'ACTIVE'
    };
  }

  function computeHistoricalTrendAvg() {
    var list = Array.isArray(FF.state.tren_6_bulan) ? FF.state.tren_6_bulan : [];
    var incSum = 0;
    var expSum = 0;
    var count = 0;
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item) continue;
      var inc = toZeroNum(item.income);
      var exp = toZeroNum(item.expense);
      if (inc > 0 || exp > 0) {
        incSum += inc;
        expSum += exp;
        count++;
      }
    }
    return {
      avgIncome: count > 0 ? incSum / count : 0,
      avgExpense: count > 0 ? expSum / count : 0,
      activeMonths: count
    };
  }

  function findTrendMonth(ym) {
    var tren = Array.isArray(FF.state.tren_6_bulan) ? FF.state.tren_6_bulan : [];
    for (var i = 0; i < tren.length; i++) {
      if (tren[i] && String(tren[i].bulan || '') === ym) {
        return tren[i];
      }
    }
    return null;
  }

  function computeBudgetProjection(ym, totalLimit, totalReal) {
    var today = todayWita();
    var todayYm = today.slice(0, 7);
    var hist = computeHistoricalTrendAvg();
    var kpi = FF.state.dashboard_kpi || {};
    var parts = ym.split('-');
    var daysInMonth = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10), 0).getDate();

    if (ym === todayYm) {
      var elapsed = Math.max(1, Math.min(daysInMonth, parseInt(today.slice(8, 10), 10)));
      var dailyBurn = totalReal / elapsed;
      var projectedExpense = dailyBurn * daysInMonth;
      var curTrend = findTrendMonth(todayYm);
      var kpiInc = getActiveMonth() === todayYm ? toZeroNum(kpi.pemasukan_bulan_ini) : 0;
      var expectedIncome = kpiInc || (curTrend ? toZeroNum(curTrend.income) : 0) || hist.avgIncome;
      return {
        mode: 'current',
        modeLabel: 'Proyeksi Akhir Bulan (Hari ke-' + elapsed + ' dari ' + daysInMonth + ')',
        projectedExpense: projectedExpense,
        expectedIncome: expectedIncome,
        projectedSurplus: expectedIncome - projectedExpense,
        dailyBurn: dailyBurn,
        varianceVsBudget: totalLimit - projectedExpense,
        activeMonths: hist.activeMonths
      };
    }

    if (ym > todayYm) {
      var estExp = totalLimit > 0 ? totalLimit : hist.avgExpense;
      return {
        mode: 'future',
        modeLabel: 'Estimasi Bulan Mendatang (berdasarkan budget & rata-rata historis)',
        projectedExpense: estExp,
        expectedIncome: hist.avgIncome,
        projectedSurplus: hist.avgIncome - estExp,
        dailyBurn: estExp / daysInMonth,
        varianceVsBudget: totalLimit - estExp,
        activeMonths: hist.activeMonths
      };
    }

    var pastTrend = findTrendMonth(ym);
    var pastInc = pastTrend ? toZeroNum(pastTrend.income) : hist.avgIncome;
    var pastExp = totalReal > 0 ? totalReal : (pastTrend ? toZeroNum(pastTrend.expense) : 0);
    return {
      mode: 'past',
      modeLabel: 'Realisasi Akhir Periode (Selesai)',
      projectedExpense: pastExp,
      expectedIncome: pastInc,
      projectedSurplus: pastInc - pastExp,
      dailyBurn: pastExp / daysInMonth,
      varianceVsBudget: totalLimit - pastExp,
      activeMonths: hist.activeMonths
    };
  }

  function renderBudgetCompareChart(canvasId, rows) {
    destroyChart('budgetCompareChart');
    var canvas = document.getElementById(canvasId);
    if (!canvas || typeof window.Chart === 'undefined' || !rows.length) return;
    var ctx = canvas.getContext('2d');
    var dark = isDarkTheme();
    var tickColor = dark ? '#94a3b8' : '#475569';
    var gridColor = dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.22)';
    FF.charts.budgetCompareChart = new window.Chart(ctx, {
      type: 'bar',
      data: {
        labels: rows.map(function (r) { return r.Nama_Kategori; }),
        datasets: [
          {
            label: 'Batas Budget',
            data: rows.map(function (r) { return r.Batas_Budget; }),
            backgroundColor: dark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(148, 163, 184, 0.55)',
            borderColor: dark ? '#94a3b8' : '#64748b',
            borderWidth: 1,
            borderRadius: 4
          },
          {
            label: 'Realisasi',
            data: rows.map(function (r) { return r.Realisasi; }),
            backgroundColor: rows.map(function (r) {
              if (r.Persen_Pakai > 100) return 'rgba(239, 68, 68, 0.85)';
              if (r.Persen_Pakai >= 80) return 'rgba(245, 158, 11, 0.85)';
              return 'rgba(16, 185, 129, 0.85)';
            }),
            borderRadius: 4
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', labels: { color: tickColor, boxWidth: 12, usePointStyle: true } },
          tooltip: {
            callbacks: {
              label: function (context) {
                return context.dataset.label + ': ' + fmtRp(context.parsed.y);
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: tickColor }
          },
          y: {
            suggestedMin: 0,
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              callback: function (value) { return fmtShortRp(value); }
            }
          }
        }
      }
    });
  }

  function updateBudgetSimReadout(container, proj, simPct) {
    var savedAmount = Math.max(0, proj.projectedExpense) * (simPct / 100);
    var simExpense = proj.projectedExpense - savedAmount;
    var simSurplus = proj.expectedIncome - simExpense;

    var lbl = container.querySelector('#budgetSimPctLabel');
    var expEl = container.querySelector('#budgetSimExpense');
    var saveEl = container.querySelector('#budgetSimSaving');
    var surEl = container.querySelector('#budgetSimSurplus');

    if (lbl) lbl.textContent = simPct + '%';
    if (expEl) expEl.textContent = fmtRp(simExpense);
    if (saveEl) saveEl.textContent = '+' + fmtRp(savedAmount);
    if (surEl) {
      surEl.textContent = fmtRp(simSurplus);
      surEl.classList.toggle('ff-amt-income', simSurplus >= 0);
      surEl.classList.toggle('ff-amt-expense', simSurplus < 0);
    }
  }

  function renderBudgeting(containerArg) {
    ensureModuleStateDefaults();
    var container = getContainer(containerArg, 'view-budget');
    if (!container) return;

    var ym = FF.state.budgetMonth;
    var months = buildMonthOptions([ym]);
    var allBudgets = (Array.isArray(FF.state.budgeting_bulanan) ? FF.state.budgeting_bulanan : [])
      .filter(isActiveRecord);

    var monthRows = allBudgets
      .filter(function (b) { return String(b.Bulan_YYYY_MM || '') === ym; })
      .map(normalizeBudgetRow)
      .sort(function (a, b) { return b.Persen_Pakai - a.Persen_Pakai; });

    var totalLimit = 0;
    var totalReal = 0;
    var overCount = 0;
    for (var i = 0; i < monthRows.length; i++) {
      totalLimit += monthRows[i].Batas_Budget;
      totalReal += monthRows[i].Realisasi;
      if (monthRows[i].Persen_Pakai > 100) overCount++;
    }
    var totalSisa = totalLimit - totalReal;
    var totalPct = totalLimit > 0 ? (totalReal / totalLimit) * 100 : 0;
    var proj = computeBudgetProjection(ym, totalLimit, totalReal);
    var simPct = Math.max(0, Math.min(50, toNum(FF.state.budgetSimCutPct, 15)));

    var monthOptHtml = '';
    for (var m = 0; m < months.length; m++) {
      var mv = months[m];
      monthOptHtml += '<option value="' + esc(mv) + '"' + (mv === ym ? ' selected' : '') + '>' + esc(fmtMonthLabel(mv, false)) + '</option>';
    }

    var listHtml = '';
    if (monthRows.length === 0) {
      listHtml = (
        '<div class="ff-empty-state">' +
          '<p>Belum ada budget untuk periode ' + esc(fmtMonthLabel(ym, false)) + '.</p>' +
          '<div class="ff-action-group ff-center">' +
            '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="copy-budget-prev" data-bulan="' + esc(ym) + '">Salin dari Bulan Lalu</button>' +
            '<button type="button" class="ff-btn ff-btn-sm ff-btn-primary" data-action="new-budget" data-bulan="' + esc(ym) + '">+ Atur Budget</button>' +
          '</div>' +
        '</div>'
      );
    } else {
      listHtml = '<div class="ff-budget-list">';
      for (var r = 0; r < monthRows.length; r++) {
        var row = monthRows[r];
        var meta = getCategoryMeta(row.Nama_Kategori);
        var barW = Math.max(0, Math.min(100, row.Persen_Pakai));
        var tone = row.Persen_Pakai > 100 ? 'is-over' : (row.Persen_Pakai >= 80 ? 'is-warn' : 'is-safe');
        var statusText = row.Persen_Pakai > 100 ? 'Overbudget' : (row.Persen_Pakai >= 80 ? 'Waspada' : 'Aman');

        listHtml += (
          '<div class="ff-budget-item ' + tone + '">' +
            '<div class="ff-budget-head">' +
              '<div class="ff-tx-cat-cell">' +
                '<span class="ff-cat-dot" style="background:' + esc(meta.Warna_Hex) + '">' + esc(meta.Ikon_Huruf) + '</span>' +
                '<div>' +
                  '<div class="ff-item-title">' + esc(row.Nama_Kategori) + ' <span class="ff-budget-pill ' + tone + '">' + esc(statusText) + '</span></div>' +
                  '<div class="ff-item-sub">Realisasi ' + esc(fmtRp(row.Realisasi)) + ' dari ' + esc(fmtRp(row.Batas_Budget)) + '</div>' +
                '</div>' +
              '</div>' +
              '<div class="ff-budget-right">' +
                '<strong class="' + (row.Sisa < 0 ? 'ff-amt-expense' : 'ff-amt-income') + '">' +
                  esc(row.Sisa < 0 ? 'Lebih ' + fmtRp(Math.abs(row.Sisa)) : 'Sisa ' + fmtRp(row.Sisa)) +
                '</strong>' +
                '<div class="ff-action-group ff-no-print">' +
                  '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-budget" data-id="' + esc(row.ID_Budget) + '">Edit</button>' +
                  '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-budget" data-id="' + esc(row.ID_Budget) + '">Hapus</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="ff-progress-track">' +
              '<div class="ff-progress-fill ' + tone + '" style="width:' + barW.toFixed(1) + '%"></div>' +
            '</div>' +
            '<div class="ff-goal-meta">' +
              '<span>Persen terpakai</span>' +
              '<strong>' + esc(fmtPct(row.Persen_Pakai, { decimals: 1, showPlus: false })) + '</strong>' +
            '</div>' +
          '</div>'
        );
      }
      listHtml += '</div>';
    }

    container._budgetProj = proj;

    container.innerHTML = (
      '<section class="ff-view-header">' +
        '<div>' +
          '<h2 class="ff-view-title">Budgeting &amp; Prediksi</h2>' +
          '<p class="ff-view-sub">Periode: ' + esc(fmtMonthLabel(ym, false)) + ' · ' + esc(overCount) + ' kategori overbudget</p>' +
        '</div>' +
        '<div class="ff-header-actions ff-no-print">' +
          '<select id="budgetMonthSelect" class="ff-select" aria-label="Pilih bulan budgeting">' + monthOptHtml + '</select>' +
          '<button type="button" class="ff-btn ff-btn-outline" data-action="copy-budget-prev" data-bulan="' + esc(ym) + '">Salin Bulan Lalu</button>' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="new-budget" data-bulan="' + esc(ym) + '">+ Atur Budget</button>' +
        '</div>' +
      '</section>' +

      '<div class="ff-kpi-grid ff-kpi-grid-4">' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Batas Budget</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(totalLimit)) + '</div>' +
          '<div class="ff-kpi-sub">' + esc(monthRows.length) + ' kategori aktif</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Realisasi</div>' +
          '<div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(totalReal)) + '</div>' +
          '<div class="ff-kpi-sub">Pengeluaran tercatat periode ini</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">' + (totalSisa < 0 ? 'Overbudget' : 'Total Sisa Budget') + '</div>' +
          '<div class="ff-kpi-val ' + (totalSisa < 0 ? 'ff-amt-expense' : 'ff-amt-income') + '">' + esc(fmtRp(totalSisa)) + '</div>' +
          '<div class="ff-kpi-sub">' + (overCount > 0 ? esc(overCount) + ' kategori melewati batas' : 'Semua masih dalam kendali') + '</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Persen Terpakai</div>' +
          '<div class="ff-kpi-val ' + (totalPct > 100 ? 'ff-amt-expense' : (totalPct >= 80 ? 'ff-amt-warning' : 'ff-amt-income')) + '">' + esc(fmtPct(totalPct, { decimals: 1, showPlus: false })) + '</div>' +
          '<div class="ff-kpi-sub">Terhadap total batas budget</div>' +
        '</article>' +
      '</div>' +

      '<div class="ff-grid-2">' +
        '<article class="ff-card">' +
          '<div class="ff-card-head"><h3 class="ff-card-title">Batas Budget vs Realisasi</h3></div>' +
          (monthRows.length > 0
            ? '<div class="ff-chart-box" style="position:relative;height:250px;width:100%;"><canvas id="budgetCompareChart"></canvas></div>'
            : '<div class="ff-empty-state"><p>Tambahkan budget untuk melihat grafik perbandingan.</p></div>') +
        '</article>' +

        '<article class="ff-card">' +
          '<div class="ff-card-head">' +
            '<div>' +
              '<h3 class="ff-card-title">Prediksi &amp; Simulasi Hemat</h3>' +
              '<p class="ff-card-sub">' + esc(proj.modeLabel) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="ff-proj-grid">' +
            '<div class="ff-proj-stat"><span>Estimasi Pengeluaran</span><strong>' + esc(fmtRp(proj.projectedExpense)) + '</strong></div>' +
            '<div class="ff-proj-stat"><span>Rata-rata Harian</span><strong>' + esc(fmtRp(proj.dailyBurn)) + '/hr</strong></div>' +
            '<div class="ff-proj-stat"><span>Estimasi Pemasukan</span><strong>' + esc(fmtRp(proj.expectedIncome)) + '</strong></div>' +
            '<div class="ff-proj-stat"><span>Proyeksi Surplus</span><strong class="' + (proj.projectedSurplus >= 0 ? 'ff-amt-income' : 'ff-amt-expense') + '">' + esc(fmtRp(proj.projectedSurplus)) + '</strong></div>' +
          '</div>' +
          '<div class="ff-sim-box">' +
            '<label for="budgetSimRange" class="ff-sim-label">Simulasi pangkas pengeluaran: <strong id="budgetSimPctLabel">' + esc(simPct) + '%</strong></label>' +
            '<input type="range" id="budgetSimRange" class="ff-range" min="0" max="50" step="5" value="' + esc(simPct) + '">' +
            '<div class="ff-proj-grid ff-proj-grid-3">' +
              '<div class="ff-proj-stat"><span>Pengeluaran Baru</span><strong id="budgetSimExpense">-</strong></div>' +
              '<div class="ff-proj-stat"><span>Potensi Hemat</span><strong id="budgetSimSaving" class="ff-amt-income">-</strong></div>' +
              '<div class="ff-proj-stat"><span>Surplus Simulasi</span><strong id="budgetSimSurplus">-</strong></div>' +
            '</div>' +
          '</div>' +
        '</article>' +
      '</div>' +

      '<article class="ff-card">' +
        '<div class="ff-card-head"><h3 class="ff-card-title">Rincian Budget Kategori</h3></div>' +
        listHtml +
      '</article>'
    );

    bindBudgetEvents(container);
    updateBudgetSimReadout(container, proj, simPct);
    if (monthRows.length > 0) {
      renderBudgetCompareChart('budgetCompareChart', monthRows);
    } else {
      destroyChart('budgetCompareChart');
    }
  }

  function bindBudgetEvents(container) {
    if (!container || container.dataset.budgetBound === '1') return;
    container.dataset.budgetBound = '1';

    container.addEventListener('change', function (ev) {
      if (!ev.target || ev.target.id !== 'budgetMonthSelect') return;
      FF.state.budgetMonth = ev.target.value || getActiveMonth();
      renderBudgeting(container);
    });

    container.addEventListener('input', function (ev) {
      if (!ev.target || ev.target.id !== 'budgetSimRange') return;
      var val = Math.max(0, Math.min(50, parseInt(ev.target.value, 10) || 0));
      FF.state.budgetSimCutPct = val;
      if (container._budgetProj) {
        updateBudgetSimReadout(container, container._budgetProj, val);
      }
    });
  }

  /* =========================================================================
   * 9. VIEW: PANDUAN PENGGUNAAN (FF.renderGuide)
   * ========================================================================= */

  function renderGuide(containerArg) {
    var container = getContainer(containerArg, 'view-guide');
    if (!container) return;

    var healthyMin = getSetting('TARGET_SKOR_HEALTHY', '85');
    var warningMin = getSetting('TARGET_SKOR_WARNING', '60');
    var versi = 'V2.0';

    container.innerHTML = (
      '<section class="ff-view-header">' +
        '<div>' +
          '<h2 class="ff-view-title">Panduan Launa Finance Pro</h2>' +
          '<p class="ff-view-sub">Referensi cepat arsitektur, alur akuntansi &amp; operasional · ' + esc(versi) + ' (WITA, UTC+8)</p>' +
        '</div>' +
      '</section>' +

      '<div class="ff-card ff-guide-quick">' +
        '<h3 class="ff-card-title">Pintasan Modul</h3>' +
        '<div class="ff-pill-group">' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="goto-view" data-view="dashboard">Dashboard</button>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="goto-view" data-view="history">Riwayat</button>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="goto-view" data-view="accounts">Akun</button>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="goto-view" data-view="goals">Target</button>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="goto-view" data-view="bills">Tagihan</button>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="goto-view" data-view="investments">Investasi</button>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="goto-view" data-view="budget">Budgeting</button>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="goto-view" data-view="settings">Pengaturan</button>' +
        '</div>' +
      '</div>' +

      '<div class="ff-guide-stack">' +
        '<details class="ff-card ff-accordion" open>' +
          '<summary class="ff-accordion-title">1. Mode Demo vs Mode Live (Google Apps Script)</summary>' +
          '<div class="ff-accordion-body">' +
            '<p>Saat pertama dibuka tanpa koneksi API, aplikasi berjalan di <strong>Mode Demo</strong> menggunakan data contoh lokal sehingga seluruh grafik dan filter bisa diuji aman tanpa mengubah spreadsheet.</p>' +
            '<p>Untuk terhubung ke spreadsheet Google Sheets asli, buka menu <strong>Pengaturan</strong>, masukkan Web App URL Apps Script dan API Token, klik <em>Simpan Koneksi</em> lalu <em>Tes Koneksi / Sinkronisasi</em>.</p>' +
          '</div>' +
        '</details>' +

        '<details class="ff-card ff-accordion" open>' +
          '<summary class="ff-accordion-title">2. Aturan Akuntansi Arus Kas (Penting)</summary>' +
          '<div class="ff-accordion-body">' +
            '<ul>' +
              '<li><strong>Tipe transaksi</strong> hanya <code>Income</code> atau <code>Expense</code>.</li>' +
              '<li><strong>Transfer antar akun</strong> ditandai oleh <code>Kategori === \'Transfer\'</code> dan <code>Transfer_Group_ID</code>. Transaksi ini otomatis <strong>dikecualikan</strong> dari Arus Kas harian, donut pengeluaran, dan top pengeluaran.</li>' +
              '<li><strong>Penyesuaian Saldo</strong> (<code>Kategori === \'Penyesuaian Saldo\'</code>) juga dikecualikan agar koreksi saldo rekening tidak merusak laporan pemasukan/pengeluaran bulanan.</li>' +
              '<li>Total tagihan pending pada Dashboard tidak menjumlahkan ulang kewajiban CC di atas item <code>CC_PayLater</code> yang sudah tercatat di daftar tagihan rutin.</li>' +
            '</ul>' +
          '</div>' +
        '</details>' +

        '<details class="ff-card ff-accordion">' +
          '<summary class="ff-accordion-title">3. Skor Kesehatan Keuangan</summary>' +
          '<div class="ff-accordion-body">' +
            '<p>Ambang status saat ini (dapat diubah di menu Pengaturan):</p>' +
            '<ul>' +
              '<li><strong class="ff-amt-income">Healthy:</strong> Skor &ge; <strong>' + esc(healthyMin) + '</strong></li>' +
              '<li><strong class="ff-amt-warning">Warning:</strong> Skor <strong>' + esc(warningMin) + '</strong> sampai <strong>' + esc(Math.max(0, Number(healthyMin) - 1)) + '</strong></li>' +
              '<li><strong class="ff-amt-expense">Critical:</strong> Skor &lt; <strong>' + esc(warningMin) + '</strong></li>' +
            '</ul>' +
          '</div>' +
        '</details>' +

        '<details class="ff-card ff-accordion">' +
          '<summary class="ff-accordion-title">4. Antrean Draft Offline &amp; Proteksi Duplikat</summary>' +
          '<div class="ff-accordion-body">' +
            '<p>Jika jaringan terputus saat menyimpan transaksi, data disimpan aman ke <code>localStorage</code> dengan <code>ID_Batch</code> yang sama sehingga pengiriman ulang bersifat <em>idempoten</em> (tidak menggandakan baris di spreadsheet).</p>' +
            '<p>Saat transaksi menggunakan <code>No_Ref</code> yang sudah ada, backend memberi peringatan konfirmasi manual sebelum menyimpan ulang.</p>' +
          '</div>' +
        '</details>' +

        '<details class="ff-card ff-accordion">' +
          '<summary class="ff-accordion-title">5. Kolom Rumus &amp; Struktur Spreadsheet</summary>' +
          '<div class="ff-accordion-body">' +
            '<p>Jangan menimpa kolom hasil rumus di spreadsheet seperti <code>Saldo_Saat_Ini</code>, <code>Nominal_Terkumpul</code>, <code>Nilai_Saat_Ini</code>, <code>Modal_Beli</code>, <code>Realisasi</code>, atau <code>Sisa</code>. Semua operasi aplikasi menggunakan soft-delete (<code>Status: \'DELETED\'</code>) agar histori &amp; formula tetap konsisten.</p>' +
          '</div>' +
        '</details>' +
      '</div>'
    );
  }

  /* =========================================================================
   * 10. VIEW: PENGATURAN APLIKASI (FF.renderSettings)
   * ========================================================================= */

  function getApiConfigFormValues() {
    var apiUrlEl = document.getElementById('settingApiUrl');
    var apiTokenEl = document.getElementById('settingApiToken');
    return {
      apiUrl: apiUrlEl ? String(apiUrlEl.value || '').trim() : '',
      apiToken: apiTokenEl ? String(apiTokenEl.value || '').trim() : ''
    };
  }

  function getAppSettingsFormValues() {
    var inputs = document.querySelectorAll('[data-setting-key]');
    var appSettings = [];
    var settingsMap = {};
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      if (el.readOnly) continue;
      var key = String(el.getAttribute('data-setting-key') || '').trim();
      if (!key || SENSITIVE_KEY_RE.test(key)) continue;
      var val = String(el.value === null || el.value === undefined ? '' : el.value).trim();
      appSettings.push({ Key: key, Value: val });
      settingsMap[key] = val;
    }
    return {
      appSettings: appSettings,
      settings: settingsMap
    };
  }

  function getSettingsFormValues() {
    var api = getApiConfigFormValues();
    var app = getAppSettingsFormValues();
    return {
      apiUrl: api.apiUrl,
      apiToken: api.apiToken,
      appSettings: app.appSettings
    };
  }

  function exportBackupJson() {
    var snapshot = {
      exported_at: new Date().toISOString(),
      timezone: 'Asia/Makassar',
      versi: 'V2.0',
      mode: getAppMode(),
      state: stripSensitive({
        dashboard_kpi: FF.state.dashboard_kpi || {},
        master_akun: FF.state.master_akun || [],
        master_kategori: FF.state.master_kategori || [],
        log_transaksi_bulan_ini: FF.state.log_transaksi_bulan_ini || [],
        goals_tabungan: FF.state.goals_tabungan || [],
        log_mutasi_goal: FF.state.log_mutasi_goal || [],
        tagihan_rutin: FF.state.tagihan_rutin || [],
        portofolio_investasi: FF.state.portofolio_investasi || [],
        budgeting_bulanan: FF.state.budgeting_bulanan || [],
        pengaturan_app: FF.state.pengaturan_app || []
      })
    };
    downloadFile(
      'launa-finance-pro-backup-' + todayWita() + '.json',
      JSON.stringify(snapshot, null, 2),
      'application/json;charset=utf-8;'
    );
    notify('Backup JSON berhasil diunduh (tanpa API token & key sensitif).', 'success');
  }

  function renderSettings(containerArg) {
    ensureModuleStateDefaults();
    var container = getContainer(containerArg, 'view-settings');
    if (!container) return;

    var cfg = getApiConfig();
    var mode = getAppMode();
    var drafts = getPendingDraftsList();
    var map = getSettingsMap();
    var knownKeys = {};
    var formFieldsHtml = '';

    for (var i = 0; i < KNOWN_SETTINGS_META.length; i++) {
      var meta = KNOWN_SETTINGS_META[i];
      knownKeys[meta.key] = true;
      var curVal = map[meta.key] ? map[meta.key].Value : getSetting(meta.key, '');
      if (meta.key === 'TIMEZONE' && !curVal) curVal = 'Asia/Makassar';
      if (meta.key === 'CURRENCY' && !curVal) curVal = 'IDR';
      if (meta.key === 'TARGET_SKOR_HEALTHY' && !curVal) curVal = '85';
      if (meta.key === 'TARGET_SKOR_WARNING' && !curVal) curVal = '60';
      if (meta.key === 'VERSI_APP' && !curVal) curVal = 'Launa Finance Pro V2.0';

      var inputHtml = '';
      if (meta.type === 'select') {
        inputHtml = '<select id="setting_' + esc(meta.key) + '" class="ff-select" data-setting-key="' + esc(meta.key) + '">';
        for (var o = 0; o < meta.options.length; o++) {
          var opt = meta.options[o];
          inputHtml += '<option value="' + esc(opt) + '"' + (String(curVal).toLowerCase() === opt ? ' selected' : '') + '>' + esc(opt) + '</option>';
        }
        inputHtml += '</select>';
      } else if (meta.type === 'readonly') {
        inputHtml = '<input type="text" id="setting_' + esc(meta.key) + '" class="ff-input" data-setting-key="' + esc(meta.key) + '" value="' + esc(curVal) + '" readonly>';
      } else if (meta.type === 'number') {
        inputHtml = '<input type="number" id="setting_' + esc(meta.key) + '" class="ff-input" data-setting-key="' + esc(meta.key) + '" value="' + esc(curVal) + '" min="' + esc(meta.min) + '" max="' + esc(meta.max) + '">';
      } else if (meta.type === 'month') {
        inputHtml = '<input type="month" id="setting_' + esc(meta.key) + '" class="ff-input" data-setting-key="' + esc(meta.key) + '" value="' + esc(curVal) + '">';
      } else {
        inputHtml = '<input type="text" id="setting_' + esc(meta.key) + '" class="ff-input" data-setting-key="' + esc(meta.key) + '" value="' + esc(curVal) + '">';
      }

      formFieldsHtml += (
        '<div class="ff-form-group">' +
          '<label for="setting_' + esc(meta.key) + '" class="ff-label">' + esc(meta.label) + ' <span class="ff-code-tag">' + esc(meta.key) + '</span></label>' +
          inputHtml +
          '<div class="ff-field-hint">' + esc((map[meta.key] && map[meta.key].Keterangan) || meta.desc) + '</div>' +
        '</div>'
      );
    }

    var customRowsHtml = '';
    var allKeys = Object.keys(map).sort();
    for (var k = 0; k < allKeys.length; k++) {
      var ck = allKeys[k];
      if (knownKeys[ck]) continue;
      var crow = map[ck];
      var isSensitive = SENSITIVE_KEY_RE.test(ck);
      var displayVal = isSensitive ? '***' : redactTokenInText(crow.Value);
      customRowsHtml += (
        '<tr>' +
          '<td><code>' + esc(crow.Key) + '</code></td>' +
          '<td>' + esc(displayVal) + '</td>' +
          '<td>' + esc(crow.Keterangan || '-') + '</td>' +
          '<td class="ff-text-right ff-no-print">' +
            (isSensitive
              ? '<span class="ff-muted">Terproteksi</span>'
              : '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-setting" data-key="' + esc(crow.Key) + '">Edit</button>') +
          '</td>' +
        '</tr>'
      );
    }

    var isUrlValid = /^https:\/\/script\.google\.com\//i.test(String(cfg.url || '').trim());

    container.innerHTML = (
      '<section class="ff-view-header">' +
        '<div>' +
          '<h2 class="ff-view-title">Pengaturan Aplikasi</h2>' +
          '<p class="ff-view-sub">Koneksi Google Apps Script, parameter <code>Pengaturan_App</code> &amp; antrean draft offline</p>' +
        '</div>' +
        '<span class="ff-mode-chip ' + (mode === 'live' ? 'is-live' : 'is-demo') + '">' +
          (mode === 'live' ? 'MODE LIVE' : 'MODE DEMO') +
        '</span>' +
      '</section>' +

      /* Bagian 1: Koneksi API */
      '<article class="ff-card">' +
        '<div class="ff-card-head">' +
          '<div>' +
            '<h3 class="ff-card-title">Koneksi API Backend (Apps Script)</h3>' +
            '<p class="ff-card-sub">Disimpan lokal di <code>localStorage</code> (' + esc(cfg.urlKey) + ' &amp; ' + esc(cfg.tokenKey) + ')</p>' +
          '</div>' +
          '<span class="ff-badge ' + (isUrlValid && cfg.token ? 'ff-badge-paid' : 'ff-badge-pending') + '">' +
            (isUrlValid && cfg.token ? 'Siap Terhubung' : 'Belum Lengkap') +
          '</span>' +
        '</div>' +

        '<div class="ff-form-grid ff-form-grid-2">' +
          '<div class="ff-form-group">' +
            '<label for="settingApiUrl" class="ff-label">Web App URL</label>' +
            '<input type="url" id="settingApiUrl" class="ff-input" placeholder="https://script.google.com/macros/s/.../exec" value="' + esc(cfg.url) + '" autocomplete="off" spellcheck="false">' +
          '</div>' +
          '<div class="ff-form-group">' +
            '<label for="settingApiToken" class="ff-label">API Token</label>' +
            '<div class="ff-input-group">' +
              '<input type="password" id="settingApiToken" class="ff-input" placeholder="Masukkan TOKEN_API..." value="' + esc(cfg.token) + '" autocomplete="off" spellcheck="false">' +
              '<button type="button" id="settingToggleToken" class="ff-btn ff-btn-sm ff-btn-outline" data-action="settings-toggle-token">Lihat</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="ff-action-group ff-wrap">' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="save-api-config">Simpan Koneksi</button>' +
          '<button type="button" class="ff-btn ff-btn-outline" data-action="test-api-connection">Tes Koneksi</button>' +
          '<button type="button" class="ff-btn ff-btn-outline" data-action="sync-now">↻ Sinkronkan Sekarang</button>' +
          (mode === 'live'
            ? '<button type="button" class="ff-btn ff-btn-ghost" data-action="switch-mode" data-mode="demo">Beralih ke Demo</button>'
            : '<button type="button" class="ff-btn ff-btn-ghost" data-action="switch-mode" data-mode="live">Beralih ke Live</button>') +
        '</div>' +
      '</article>' +

      /* Bagian 2: Pengaturan_App */
      '<article class="ff-card">' +
        '<div class="ff-card-head">' +
          '<div>' +
            '<h3 class="ff-card-title">Parameter Aplikasi (Pengaturan_App)</h3>' +
            '<p class="ff-card-sub">Perubahan threshold langsung memengaruhi warna gauge Status Keuangan Dashboard</p>' +
          '</div>' +
        '</div>' +
        '<div class="ff-form-grid ff-form-grid-2">' + formFieldsHtml + '</div>' +
        '<div class="ff-action-group">' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="save-app-settings">Simpan Pengaturan</button>' +
        '</div>' +

        (customRowsHtml
          ? '<div class="ff-divider"></div>' +
            '<h4 class="ff-sub-title">Key Tambahan</h4>' +
            '<div class="ff-table-wrap">' +
              '<table class="ff-table">' +
                '<thead><tr><th>Key</th><th>Value</th><th>Keterangan</th><th class="ff-text-right">Aksi</th></tr></thead>' +
                '<tbody>' + customRowsHtml + '</tbody>' +
              '</table>' +
            '</div>'
          : '') +
      '</article>' +

      /* Bagian 3: Draft Offline & Backup */
      '<article class="ff-card">' +
        '<div class="ff-card-head">' +
          '<div>' +
            '<h3 class="ff-card-title">Antrean Draft Offline &amp; Pemeliharaan</h3>' +
            '<p class="ff-card-sub">' + esc(drafts.length) + ' draft menunggu sinkronisasi di perangkat ini</p>' +
          '</div>' +
        '</div>' +
        '<div class="ff-action-group ff-wrap">' +
          '<button type="button" class="ff-btn ff-btn-outline" data-action="open-drafts">Lihat Antrean Draft (' + esc(drafts.length) + ')</button>' +
          '<button type="button" class="ff-btn ff-btn-outline" data-action="retry-drafts"' + (drafts.length === 0 ? ' disabled' : '') + '>Kirim Ulang Draft</button>' +
          '<button type="button" class="ff-btn ff-btn-outline" data-action="settings-export-backup">Export Backup JSON</button>' +
          '<button type="button" class="ff-btn ff-btn-danger-ghost" data-action="reset-local-cache">Reset Cache Lokal</button>' +
        '</div>' +
      '</article>'
    );

    bindSettingsEvents(container);
  }

  function bindSettingsEvents(container) {
    if (!container || container.dataset.settingsBound === '1') return;
    container.dataset.settingsBound = '1';

    container.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');

      if (action === 'settings-toggle-token') {
        var inp = container.querySelector('#settingApiToken');
        if (!inp) return;
        var isPass = inp.type === 'password';
        inp.type = isPass ? 'text' : 'password';
        btn.textContent = isPass ? 'Sembunyi' : 'Lihat';
      } else if (action === 'settings-export-backup') {
        exportBackupJson();
      }
    });
  }

  /* =========================================================================
   * 11. EKSPOR PUBLIK KE NAMESPACE window.FF
   * ========================================================================= */

  FF.NAV_ITEMS = NAV_ITEMS;
  FF.initRouter = initRouter;
  FF.navigate = navigate;
  FF.refreshCurrentView = refreshCurrentView;
  FF.renderSidebar = renderSidebar;
  FF.toggleSidebar = toggleSidebar;
  FF.updateNavBadges = updateNavBadges;

  FF.renderAccounts = renderAccounts;
  FF.renderGoals = renderGoals;
  FF.renderBills = renderBills;
  FF.renderInvestments = renderInvestments;
  FF.renderBudgeting = renderBudgeting;
  FF.renderGuide = renderGuide;
  FF.renderSettings = renderSettings;

  FF.exportInvestmentsCsv = exportInvestmentsCsv;
  FF.exportBackupJson = exportBackupJson;
  FF.getApiConfigFormValues = getApiConfigFormValues;
  FF.getAppSettingsFormValues = getAppSettingsFormValues;
  FF.getSettingsFormValues = getSettingsFormValues;
})(window);
// === END OF js/views-modules.js ===