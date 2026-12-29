/**
 * js/charts-dashboard.js
 * Launa Finance Pro V2.0 — Tahap 3.2 (Synced with js/core.js & Tahap 3.5)
 *
 * Modul renderer untuk:
 *   1. Dashboard         -> FF.renderDashboard(container)
 *   2. Riwayat Transaksi -> await FF.renderHistory(container)
 *   3. Laporan Keuangan  -> await FF.renderReport(container, options)
 *
 * Zona waktu: Asia/Makassar (WITA, UTC+8)
 * Dependensi: window.FF (js/core.js), window.Chart (Chart.js v4)
 */
(function (window) {
  'use strict';

  var FF = (window.FF = window.FF || {});
  FF.state = FF.state || {};
  FF.charts = FF.charts || {};

  /* =========================================================================
   * 1. KONSTANTA & HELPER AMAN
   * ========================================================================= */

  var PAGE_SIZE = 12;
  var HISTORY_PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 200];
  var HISTORY_DEFAULT_PAGE_SIZE = 50;
  var EXPORT_PAGE_SIZE = 5000;
  var MAX_EXPORT_PAGES = 20;
  var DEFAULT_COLOR = '#64748b';

  function sanitizeHistoryPageSize(value) {
    var num = parseInt(value, 10);
    return HISTORY_PAGE_SIZE_OPTIONS.indexOf(num) >= 0 ? num : HISTORY_DEFAULT_PAGE_SIZE;
  }

  function persistHistoryPageSize(pageSize) {
    try {
      var filterKey = (FF.STORAGE_KEYS && FF.STORAGE_KEYS.FILTER_STATE) || 'ffpro_filter_state';
      var saved = (typeof FF.storageGetJSON === 'function' ? FF.storageGetJSON(filterKey, {}) : null) || {};
      saved.page_size = sanitizeHistoryPageSize(pageSize);
      if (typeof FF.storageSetJSON === 'function') {
        FF.storageSetJSON(filterKey, saved);
      }
    } catch (_err) {
      // Abaikan jika penyimpanan lokal dibatasi
    }
  }
  var MONTHS_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'
  ];
  var MONTHS_FULL = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  var historyReqSeq = 0;
  var reportReqSeq = 0;
  var historySearchTimer = null;
  var reportCategoryCache = {};
  var lastSeenMode = '';

  function toNum(val, fallback) {
    if (val === null || val === undefined || val === '') {
      return fallback === undefined ? 0 : fallback;
    }
    var n = Number(val);
    return Number.isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }

  function toZeroNum(val) {
    var n = Number(val);
    return Number.isFinite(n) ? n : 0;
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
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
    var s = String(val === null || val === undefined ? '' : val);
    if (/^[\s]*[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    if (/[",\r\n]/.test(s)) {
      s = '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function safeFilenamePart(val) {
    return String(val || 'ALL').replace(/[^a-zA-Z0-9_-]/g, '_') || 'ALL';
  }

  function safeHex(hex, fallback) {
    var s = String(hex || '').trim();
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)) {
      return s;
    }
    return fallback || DEFAULT_COLOR;
  }

  function hexToRgba(hex, alpha) {
    var clean = safeHex(hex, DEFAULT_COLOR).replace('#', '');
    if (clean.length === 3 || clean.length === 4) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var r = parseInt(clean.slice(0, 2), 16);
    var g = parseInt(clean.slice(2, 4), 16);
    var b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
      return 'rgba(100, 116, 139, ' + alpha + ')';
    }
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
  }

  function isDarkTheme() {
    var root = document.documentElement;
    if (!root) return false;
    var attr = String(
      root.getAttribute('data-theme') || root.getAttribute('data-color-scheme') || ''
    ).toLowerCase();
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    return root.classList.contains('dark');
  }

  function getChartThemePalette() {
    var dark = isDarkTheme();
    return {
      dark: dark,
      text: dark ? '#cbd5e1' : '#475569',
      grid: dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(148, 163, 184, 0.18)',
      zeroGrid: dark ? 'rgba(203, 213, 225, 0.35)' : 'rgba(71, 85, 105, 0.32)',
      gaugeTrack: dark ? '#334155' : '#e2e8f0',
      donutBorder: dark ? '#1e293b' : '#ffffff'
    };
  }

  function fmtRp(val) {
    var n = toZeroNum(val);
    if (typeof FF.fmtRp === 'function') {
      return FF.fmtRp(n);
    }
    if (typeof FF.formatRp === 'function') {
      return FF.formatRp(n);
    }
    if (typeof FF.formatRupiah === 'function') {
      return FF.formatRupiah(n);
    }
    if (FF.state && FF.state.hideBalances) {
      return 'Rp ••••••';
    }
    var abs = Math.abs(Math.round(n));
    var formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '-Rp ' : 'Rp ') + formatted;
  }

  function fmtShortRp(val) {
    if (FF.state && FF.state.hideBalances) {
      return '•••';
    }
    var n = toZeroNum(val);
    var abs = Math.abs(n);
    var sign = n < 0 ? '-' : '';
    if (abs >= 1e9) {
      return sign + (abs / 1e9).toFixed(1).replace('.', ',') + ' M';
    }
    if (abs >= 1e6) {
      return sign + (abs / 1e6).toFixed(abs % 1e6 === 0 ? 0 : 1).replace('.', ',') + ' jt';
    }
    if (abs >= 1e3) {
      return sign + Math.round(abs / 1e3) + ' rb';
    }
    return sign + String(Math.round(abs));
  }

  function fmtPct(val, opts) {
    var cfg = {
      decimals: opts && typeof opts.decimals === 'number' ? opts.decimals : 1,
      showPlus: !!(opts && opts.showPlus)
    };
    var n = toZeroNum(val);
    var factor = Math.pow(10, cfg.decimals);
    if (Math.round(n * factor) === 0) n = 0;
    if (typeof FF.fmtPct === 'function') {
      return FF.fmtPct(n, cfg);
    }
    var prefix = cfg.showPlus && n > 0 ? '+' : '';
    return prefix + n.toFixed(cfg.decimals).replace('.', ',') + '%';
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
      var year = m[1];
      var idx = parseInt(m[2], 10) - 1;
      if (idx >= 0 && idx < 12) {
        return (shortForm ? MONTHS_SHORT[idx] : MONTHS_FULL[idx]) + ' ' + year;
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
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      return fmtDateShort(s.slice(0, 10));
    }
    if (/^\d{1,2}$/.test(s)) {
      return 'Tgl ' + Number(s);
    }
    return normalizeMonthText(s);
  }

  function fmtGoalDeadline(val) {
    var s = String(val === null || val === undefined ? '' : val).trim();
    if (!s) return 'Tanpa tenggat';
    if (/^\d{4}-\d{2}$/.test(s)) {
      return fmtMonthLabel(s, true);
    }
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

  function toWitaYmd(val) {
    var s = String(val || '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      return s;
    }
    if (/[zZ]$|[+\-]\d{2}:?\d{2}$/.test(s)) {
      var dt = new Date(s);
      if (!isNaN(dt.getTime())) {
        try {
          return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Makassar',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
          }).format(dt);
        } catch (_e) {
          return s.slice(0, 10);
        }
      }
    }
    var m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  }

  function isNewTx(tx) {
    if (!tx) return false;
    var today = todayWita();
    if (toWitaYmd(tx.Tanggal) === today) return true;
    if (tx.Updated_At && toWitaYmd(tx.Updated_At) === today) return true;
    return false;
  }

  function getCurrentMode() {
    if (typeof FF.getMode === 'function') {
      var m = String(FF.getMode() || '').toLowerCase();
      if (m === 'live' || m === 'demo') return m;
    }
    return String(FF.state.mode || 'demo').toLowerCase() === 'live' ? 'live' : 'demo';
  }

  function getActiveMonth() {
    if (typeof FF.getActiveMonth === 'function') {
      var gm = FF.getActiveMonth('active');
      if (/^\d{4}-\d{2}$/.test(String(gm || ''))) {
        return String(gm);
      }
    }
    var state = FF.state || {};
    var candidate = state.bulan_aktif || state.active_month || state.activeMonth || state.bulanAktif || state.baseBulanAktif || '';
    if (/^\d{4}-\d{2}$/.test(String(candidate))) {
      return String(candidate);
    }
    var tren = Array.isArray(state.tren_6_bulan) ? state.tren_6_bulan : [];
    for (var i = tren.length - 1; i >= 0; i--) {
      if (tren[i] && /^\d{4}-\d{2}$/.test(String(tren[i].bulan || ''))) {
        return String(tren[i].bulan);
      }
    }
    var monthTxs = Array.isArray(state.log_transaksi_bulan_ini) ? state.log_transaksi_bulan_ini : [];
    if (monthTxs.length && /^\d{4}-\d{2}/.test(String(monthTxs[0].Tanggal || ''))) {
      return String(monthTxs[0].Tanggal).slice(0, 7);
    }
    return todayWita().slice(0, 7);
  }

  function shiftYearMonth(ym, deltaMonths) {
    var m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return todayWita().slice(0, 7);
    var year = parseInt(m[1], 10);
    var month = parseInt(m[2], 10) - 1 + deltaMonths;
    var dt = new Date(Date.UTC(year, month, 1));
    return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth() + 1).padStart(2, '0');
  }

  function buildMonthOptions(extraMonths) {
    var map = {};
    var activeYm = getActiveMonth();
    var todayYm = todayWita().slice(0, 7);
    var anchorYm = activeYm > todayYm ? activeYm : todayYm;
    var i;

    for (i = 0; i < 12; i++) {
      map[shiftYearMonth(anchorYm, -i)] = true;
    }
    if (/^\d{4}-\d{2}$/.test(activeYm)) map[activeYm] = true;
    if (/^\d{4}-\d{2}$/.test(todayYm)) map[todayYm] = true;

    var tren = Array.isArray(FF.state.tren_6_bulan) ? FF.state.tren_6_bulan : [];
    for (i = 0; i < tren.length; i++) {
      if (tren[i] && /^\d{4}-\d{2}$/.test(String(tren[i].bulan || ''))) {
        map[String(tren[i].bulan)] = true;
      }
    }

    var allTx = Array.isArray(FF.state.log_transaksi_all) ? FF.state.log_transaksi_all : [];
    for (i = 0; i < allTx.length; i++) {
      var ymAll = toWitaYmd(allTx[i] && allTx[i].Tanggal).slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ymAll)) map[ymAll] = true;
    }

    var curTx = Array.isArray(FF.state.log_transaksi_bulan_ini) ? FF.state.log_transaksi_bulan_ini : [];
    for (i = 0; i < curTx.length; i++) {
      var ymCur = toWitaYmd(curTx[i] && curTx[i].Tanggal).slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ymCur)) map[ymCur] = true;
    }

    if (Array.isArray(extraMonths)) {
      for (i = 0; i < extraMonths.length; i++) {
        var ymEx = String(extraMonths[i] || '');
        if (/^\d{4}-\d{2}$/.test(ymEx)) map[ymEx] = true;
      }
    }

    return Object.keys(map).sort().reverse();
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
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (item && String(item.Nama_Kategori || '').trim().toLowerCase() === name.toLowerCase()) {
        return {
          Warna_Hex: safeHex(item.Warna_Hex, DEFAULT_COLOR),
          Ikon_Huruf: String(item.Ikon_Huruf || (name ? name.charAt(0).toUpperCase() : '?')),
          Jenis: String(item.Jenis || '')
        };
      }
    }
    return {
      Warna_Hex: DEFAULT_COLOR,
      Ikon_Huruf: name ? name.charAt(0).toUpperCase() : '?',
      Jenis: ''
    };
  }

  function getAccountName(idAkun) {
    var id = String(idAkun || '').trim();
    if (!id) return '-';
    var accounts = Array.isArray(FF.state.master_akun) ? FF.state.master_akun : [];
    for (var i = 0; i < accounts.length; i++) {
      var acc = accounts[i];
      if (acc && String(acc.ID_Akun || '').trim() === id) {
        return String(acc.Nama_Akun || id);
      }
    }
    return id;
  }

  function isTransferTx(tx) {
    if (!tx) return false;
    var cat = String(tx.Kategori || '').trim().toLowerCase();
    var tipe = String(tx.Tipe || '').trim().toLowerCase();
    var grp = String(tx.Transfer_Group_ID || '').trim();
    return cat === 'transfer' || tipe === 'transfer' || grp !== '';
  }

  function isAdjustmentTx(tx) {
    if (!tx) return false;
    return String(tx.Kategori || '').trim().toLowerCase() === 'penyesuaian saldo';
  }

  function isExcludedFromCashflow(tx) {
    if (!tx) return true;
    return isTransferTx(tx) || isAdjustmentTx(tx);
  }

  function isExcludedCategoryName(name) {
    var low = String(name || '').trim().toLowerCase();
    return low === 'transfer' || low === 'penyesuaian saldo';
  }

  function isActiveRecord(rec) {
    if (typeof FF.isActiveRecord === 'function') {
      return FF.isActiveRecord(rec);
    }
    if (!rec || typeof rec !== 'object') return false;
    var raw = rec.Status === undefined || rec.Status === null || rec.Status === '' ? 'ACTIVE' : rec.Status;
    return String(raw).trim().toUpperCase() === 'ACTIVE';
  }

  function isBillPaid(bill) {
    var raw = String((bill && bill.Status_Bayar) || '').trim().toLowerCase();
    return raw === 'paid' || raw === 'lunas' || raw === 'sudah dibayar';
  }

  function readSettingFallback(key) {
    var raw = FF.state && FF.state.pengaturan_app;
    var target = String(key || '').trim().toLowerCase();
    if (!raw || !target) return undefined;
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var row = raw[i];
        var rk = row && (row.Key !== undefined ? row.Key : row.key);
        if (String(rk || '').trim().toLowerCase() === target) {
          return row.Value !== undefined ? row.Value : row.value;
        }
      }
      return undefined;
    }
    if (typeof raw === 'object') {
      var keys = Object.keys(raw);
      for (var j = 0; j < keys.length; j++) {
        if (keys[j].trim().toLowerCase() === target) {
          return raw[keys[j]];
        }
      }
    }
    return undefined;
  }

  function getSettingNumber(key, fallbackStr) {
    var raw = undefined;
    if (typeof FF.getSetting === 'function') {
      var got = FF.getSetting(key, '');
      if (got !== null && got !== undefined && got !== '') {
        raw = got;
      }
    }
    if (raw === undefined) {
      var fb = readSettingFallback(key);
      if (fb !== null && fb !== undefined && fb !== '') {
        raw = fb;
      }
    }
    if (raw === undefined) {
      raw = fallbackStr;
    }
    return toNum(raw, Number(fallbackStr));
  }

  function getHealthStatus(scoreRaw) {
    var score = Math.max(0, Math.min(100, toZeroNum(scoreRaw)));
    var healthyMin = getSettingNumber('TARGET_SKOR_HEALTHY', '85');
    var warningMin = getSettingNumber('TARGET_SKOR_WARNING', '60');
    if (score >= healthyMin) {
      return {
        score: score,
        label: 'Healthy',
        color: '#10b981',
        cls: 'is-healthy',
        healthyMin: healthyMin,
        warningMin: warningMin
      };
    }
    if (score >= warningMin) {
      return {
        score: score,
        label: 'Warning',
        color: '#f59e0b',
        cls: 'is-warning',
        healthyMin: healthyMin,
        warningMin: warningMin
      };
    }
    return {
      score: score,
      label: 'Critical',
      color: '#ef4444',
      cls: 'is-critical',
      healthyMin: healthyMin,
      warningMin: warningMin
    };
  }

  function notify(msg, type) {
    if (typeof FF.toast === 'function') {
      FF.toast(msg, type || 'info');
      return;
    }
    if (typeof FF.showToast === 'function') {
      FF.showToast(msg, type || 'info');
      return;
    }
    if (window.console && console.log) {
      console.log('[Launa Finance Pro ' + (type || 'info') + '] ' + msg);
    }
  }

  function getContainer(target, defaultId) {
    if (target && typeof target === 'object' && target.nodeType === 1) {
      return target;
    }
    if (typeof target === 'string' && target) {
      return document.getElementById(target) || document.querySelector(target);
    }
    return document.getElementById(defaultId);
  }

  function destroyChart(key) {
    if (!key || !FF.charts) return;
    var existing = FF.charts[key];
    if (existing && typeof existing.destroy === 'function') {
      try {
        existing.destroy();
      } catch (_e) {
        // Abaikan error saat instance canvas sudah lepas dari DOM
      }
    }
    delete FF.charts[key];
  }

  function destroyAllCharts() {
    if (!FF.charts) return;
    var keys = Object.keys(FF.charts);
    for (var i = 0; i < keys.length; i++) {
      destroyChart(keys[i]);
    }
  }

  function setChartUnavailable(canvas, msg) {
    if (!canvas || !canvas.parentElement) return;
    var box = canvas.parentElement;
    canvas.style.display = 'none';
    var note = box.querySelector('.ff-chart-fallback');
    if (!note) {
      note = document.createElement('div');
      note.className = 'ff-empty-state ff-chart-fallback';
      box.appendChild(note);
    }
    note.innerHTML = '<p>' + esc(msg || 'Grafik tidak tersedia (Chart.js belum dimuat).') + '</p>';
  }

  function clearChartUnavailable(canvas) {
    if (!canvas || !canvas.parentElement) return;
    canvas.style.display = '';
    var note = canvas.parentElement.querySelector('.ff-chart-fallback');
    if (note) note.remove();
  }

  function ensureStateDefaults() {
    var activeYm = getActiveMonth();
    var curMode = getCurrentMode();
    var modeChanged = lastSeenMode !== '' && lastSeenMode !== curMode;
    lastSeenMode = curMode;

    if (modeChanged) {
      reportCategoryCache = {};
    }

    if (!FF.state.dashCashflowMode) {
      FF.state.dashCashflowMode = 'all';
    }
    if (!FF.state.riwayatFilter || typeof FF.state.riwayatFilter !== 'object') {
      FF.state.riwayatFilter = {
        bulan: activeYm,
        tipe: 'ALL',
        q: '',
        page: 1,
        page_size: HISTORY_DEFAULT_PAGE_SIZE
      };
    } else {
      var rawBulan = String(FF.state.riwayatFilter.bulan || '');
      if (modeChanged || !rawBulan || (rawBulan !== 'ALL' && !/^\d{4}-\d{2}$/.test(rawBulan))) {
        FF.state.riwayatFilter.bulan = activeYm;
      }
      if (!FF.state.riwayatFilter.tipe) FF.state.riwayatFilter.tipe = 'ALL';
      if (typeof FF.state.riwayatFilter.q !== 'string') FF.state.riwayatFilter.q = '';
      if (modeChanged || !FF.state.riwayatFilter.page || FF.state.riwayatFilter.page < 1) {
        FF.state.riwayatFilter.page = 1;
      }
      FF.state.riwayatFilter.page_size = sanitizeHistoryPageSize(FF.state.riwayatFilter.page_size);
    }
    if (!FF.state.riwayatData || typeof FF.state.riwayatData !== 'object') {
      FF.state.riwayatData = {
        items: [],
        total: 0,
        total_rows: 0,
        page: 1,
        page_size: FF.state.riwayatFilter.page_size,
        total_pages: 1,
        sum_income: 0,
        sum_expense: 0
      };
    }
    if (modeChanged || !FF.state.laporanMonth || !/^\d{4}-\d{2}$/.test(String(FF.state.laporanMonth))) {
      FF.state.laporanMonth = activeYm;
      FF.state.laporanPage = 1;
    }
    if (!FF.state.laporanPage || FF.state.laporanPage < 1) {
      FF.state.laporanPage = 1;
    }
    if (!FF.state.laporanData || typeof FF.state.laporanData !== 'object') {
      FF.state.laporanData = {
        items: [],
        total: 0,
        total_rows: 0,
        page: 1,
        page_size: PAGE_SIZE,
        total_pages: 1,
        sum_income: 0,
        sum_expense: 0
      };
    }
  }

  function normalizeTxListPayload(res, fallbackPage, fallbackPageSize) {
    var d = (res && res.data && typeof res.data === 'object') ? res.data : {};
    var items = Array.isArray(d.items) ? d.items : [];
    var pageSize = Math.max(1, toNum(d.page_size, fallbackPageSize || PAGE_SIZE));
    var totalRows = Math.max(0, toNum(
      d.total_rows !== undefined ? d.total_rows : d.total,
      items.length
    ));
    var totalPages = Math.max(1, toNum(
      d.total_pages,
      Math.ceil(totalRows / pageSize) || 1
    ));
    var page = Math.min(Math.max(1, toNum(d.page, fallbackPage || 1)), totalPages);
    return {
      items: items,
      total: totalRows,
      total_rows: totalRows,
      page: page,
      page_size: pageSize,
      total_pages: totalPages,
      sum_income: toZeroNum(d.sum_income),
      sum_expense: toZeroNum(d.sum_expense)
    };
  }

  async function fetchAllTransactions(params) {
    if (typeof FF.loadTransactions !== 'function') {
      throw new Error('FF.loadTransactions tidak tersedia.');
    }
    var baseParams = {
      bulan: params.bulan || 'ALL',
      tipe: params.tipe || 'ALL',
      q: params.q || '',
      page: 1,
      page_size: EXPORT_PAGE_SIZE
    };
    var firstRes = await FF.loadTransactions(baseParams);
    if (!firstRes || firstRes.status !== 'ok') {
      throw new Error((firstRes && firstRes.message) || 'Gagal memuat seluruh transaksi.');
    }
    var firstData = normalizeTxListPayload(firstRes, 1, EXPORT_PAGE_SIZE);
    var collected = firstData.items.slice();
    var totalPages = Math.min(firstData.total_pages, MAX_EXPORT_PAGES);
    var truncated = firstData.total_pages > MAX_EXPORT_PAGES;
    var failedPage = 0;

    for (var p = 2; p <= totalPages; p++) {
      var nextRes = await FF.loadTransactions({
        bulan: baseParams.bulan,
        tipe: baseParams.tipe,
        q: baseParams.q,
        page: p,
        page_size: EXPORT_PAGE_SIZE
      });
      if (!nextRes || nextRes.status !== 'ok') {
        truncated = true;
        failedPage = p;
        break;
      }
      var nextData = normalizeTxListPayload(nextRes, p, EXPORT_PAGE_SIZE);
      if (nextData.items.length === 0) break;
      collected = collected.concat(nextData.items);
    }

    return {
      items: collected,
      total_rows: firstData.total_rows,
      sum_income: firstData.sum_income,
      sum_expense: firstData.sum_expense,
      truncated: truncated,
      failed_page: failedPage
    };
  }

  function downloadCsv(filename, headers, rows) {
    var lines = [headers.map(csvCell).join(',')];
    for (var i = 0; i < rows.length; i++) {
      lines.push(rows[i].map(csvCell).join(','));
    }
    var csvText = '\uFEFF' + lines.join('\r\n');
    var blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function aggregateCategoriesFromTransactions(items) {
    var totals = {};
    var grandTotal = 0;
    var arr = Array.isArray(items) ? items : [];
    for (var i = 0; i < arr.length; i++) {
      var tx = arr[i];
      if (!isActiveRecord(tx)) continue;
      if (String(tx.Tipe || '').trim().toUpperCase() !== 'EXPENSE') continue;
      if (isExcludedFromCashflow(tx)) continue;
      var cat = String(tx.Kategori || 'Lainnya').trim() || 'Lainnya';
      var amt = Math.abs(toZeroNum(tx.Nominal));
      if (amt <= 0) continue;
      totals[cat] = (totals[cat] || 0) + amt;
      grandTotal += amt;
    }
    return Object.keys(totals).map(function (cat) {
      var meta = getCategoryMeta(cat);
      var nom = totals[cat];
      return {
        nama_kategori: cat,
        nominal: nom,
        persen_pct: grandTotal > 0 ? (nom / grandTotal) * 100 : 0,
        warna_hex: meta.Warna_Hex,
        ikon_huruf: meta.Ikon_Huruf
      };
    }).sort(function (a, b) {
      return b.nominal - a.nominal;
    });
  }

  function normalizeExpenseCategories(rawList, fallbackTxList) {
    var filtered = [];
    if (Array.isArray(rawList) && rawList.length > 0) {
      var totalFiltered = 0;
      var hadExcluded = false;
      for (var i = 0; i < rawList.length; i++) {
        var c = rawList[i];
        if (!c) continue;
        var name = String(c.nama_kategori || '').trim();
        if (!name) continue;
        if (isExcludedCategoryName(name)) {
          hadExcluded = true;
          continue;
        }
        var nom = Math.abs(toZeroNum(c.nominal));
        if (nom <= 0) continue;
        var meta = getCategoryMeta(name);
        filtered.push({
          nama_kategori: name,
          nominal: nom,
          persen_pct: toZeroNum(c.persen_pct),
          warna_hex: safeHex(c.warna_hex, meta.Warna_Hex),
          ikon_huruf: String(c.ikon_huruf || meta.Ikon_Huruf || name.charAt(0).toUpperCase())
        });
        totalFiltered += nom;
      }
      if (filtered.length > 0) {
        for (var j = 0; j < filtered.length; j++) {
          if ((hadExcluded || filtered[j].persen_pct <= 0) && totalFiltered > 0) {
            filtered[j].persen_pct = (filtered[j].nominal / totalFiltered) * 100;
          }
        }
        return filtered.sort(function (a, b) {
          return b.nominal - a.nominal;
        });
      }
    }
    return aggregateCategoriesFromTransactions(fallbackTxList || []);
  }

  function buildDailyCashflowSeries(items, ym) {
    var match = String(ym || '').match(/^(\d{4})-(\d{2})$/);
    var year = match ? parseInt(match[1], 10) : parseInt(todayWita().slice(0, 4), 10);
    var month = match ? parseInt(match[2], 10) : parseInt(todayWita().slice(5, 7), 10);
    var daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    var targetYm = year + '-' + String(month).padStart(2, '0');

    var labels = [];
    var fullDates = [];
    var income = [];
    var expense = [];
    var net = [];
    var d;

    for (d = 1; d <= daysInMonth; d++) {
      var dd = String(d).padStart(2, '0');
      labels.push(String(d));
      fullDates.push(targetYm + '-' + dd);
      income.push(0);
      expense.push(0);
      net.push(0);
    }

    var arr = Array.isArray(items) ? items : [];
    for (var i = 0; i < arr.length; i++) {
      var tx = arr[i];
      if (!isActiveRecord(tx)) continue;
      if (isExcludedFromCashflow(tx)) continue;
      var tgl = toWitaYmd(tx.Tanggal);
      if (!tgl || tgl.slice(0, 7) !== targetYm) continue;
      var dayIdx = parseInt(tgl.slice(8, 10), 10) - 1;
      if (dayIdx < 0 || dayIdx >= daysInMonth) continue;
      var nom = Math.abs(toZeroNum(tx.Nominal));
      var tipeUp = String(tx.Tipe || '').trim().toUpperCase();
      if (tipeUp === 'INCOME') {
        income[dayIdx] += nom;
      } else if (tipeUp === 'EXPENSE') {
        expense[dayIdx] += nom;
      }
    }

    for (d = 0; d < daysInMonth; d++) {
      net[d] = income[d] - expense[d];
    }

    return {
      labels: labels,
      fullDates: fullDates,
      income: income,
      expense: expense,
      net: net
    };
  }

  function renderNewBadgeHtml(tx) {
    return isNewTx(tx) ? ' <span class="ff-badge ff-badge-new">BARU</span>' : '';
  }

  function renderTxTypePill(tx) {
    if (isTransferTx(tx)) {
      return '<span class="ff-pill ff-pill-transfer">Transfer</span>';
    }
    if (isAdjustmentTx(tx)) {
      return '<span class="ff-pill ff-pill-adjust">Penyesuaian</span>';
    }
    if (tx && tx.Tipe === 'Income') {
      return '<span class="ff-pill ff-pill-income">Income</span>';
    }
    return '<span class="ff-pill ff-pill-expense">Expense</span>';
  }

  function formatTxNominalHtml(tx) {
    var nom = Math.abs(toZeroNum(tx && tx.Nominal));
    var cls = 'ff-amt-neutral';
    var prefix = '';
    if (isTransferTx(tx) || isAdjustmentTx(tx)) {
      prefix = tx.Tipe === 'Income' ? '+' : '-';
      cls = isTransferTx(tx) ? 'ff-amt-transfer' : 'ff-amt-neutral';
    } else if (tx && tx.Tipe === 'Income') {
      prefix = '+';
      cls = 'ff-amt-income';
    } else {
      prefix = '-';
      cls = 'ff-amt-expense';
    }
    return '<span class="ff-tx-amount ' + cls + '">' + esc(prefix + fmtRp(nom)) + '</span>';
  }

  function renderTxTableAndCards(items, options) {
    var opts = options || {};
    var emptyText = opts.emptyText || 'Belum ada transaksi.';
    var showResetBtn = !!opts.showResetBtn;
    var rows = Array.isArray(items) ? items : [];

    if (rows.length === 0) {
      return (
        '<div class="ff-empty-state">' +
          '<p>' + esc(emptyText) + '</p>' +
          (showResetBtn
            ? '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline ff-no-print" data-action="history-reset-filter">Reset Filter</button>'
            : '') +
        '</div>'
      );
    }

    var tableRowsHtml = '';
    var mobileCardsHtml = '';

    for (var i = 0; i < rows.length; i++) {
      var tx = rows[i] || {};
      var txId = String(tx.ID_Transaksi || '');
      var catName = String(tx.Kategori || '-');
      var meta = getCategoryMeta(catName);
      var noteText = String(tx.Catatan || '').trim();
      var accName = getAccountName(tx.ID_Akun);
      var dateText = fmtDateShort(tx.Tanggal);
      var refText = String(tx.No_Ref || '').trim();
      var transferAttr = tx.Transfer_Group_ID
        ? ' data-transfer-group="' + esc(tx.Transfer_Group_ID) + '"'
        : '';

      var subMetaParts = [];
      if (noteText) subMetaParts.push(esc(noteText));
      if (refText) subMetaParts.push('Ref: ' + esc(refText));
      var subMetaHtml = subMetaParts.length
        ? '<div class="ff-tx-sub">' + subMetaParts.join(' · ') + '</div>'
        : '';

      tableRowsHtml += (
        '<tr class="ff-tx-row">' +
          '<td class="ff-col-date">' +
            '<span class="ff-tx-date">' + esc(dateText) + '</span>' +
            renderNewBadgeHtml(tx) +
          '</td>' +
          '<td class="ff-col-cat">' +
            '<div class="ff-tx-cat-cell">' +
              '<span class="ff-cat-dot" style="background:' + esc(meta.Warna_Hex) + '">' + esc(meta.Ikon_Huruf) + '</span>' +
              '<div class="ff-tx-cat-text">' +
                '<div class="ff-tx-title">' + esc(catName) + '</div>' +
                subMetaHtml +
              '</div>' +
            '</div>' +
          '</td>' +
          '<td class="ff-col-acc">' + esc(accName) + '</td>' +
          '<td class="ff-col-type">' + renderTxTypePill(tx) + '</td>' +
          '<td class="ff-col-amt ff-text-right">' + formatTxNominalHtml(tx) + '</td>' +
          '<td class="ff-col-actions ff-no-print ff-text-right">' +
            '<div class="ff-action-group">' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-tx" data-id="' + esc(txId) + '"' + transferAttr + '>Edit</button>' +
              '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-tx" data-id="' + esc(txId) + '"' + transferAttr + '>Hapus</button>' +
            '</div>' +
          '</td>' +
        '</tr>'
      );

      mobileCardsHtml += (
        '<article class="ff-tx-card">' +
          '<div class="ff-tx-card-top">' +
            '<div class="ff-tx-cat-cell">' +
              '<span class="ff-cat-dot" style="background:' + esc(meta.Warna_Hex) + '">' + esc(meta.Ikon_Huruf) + '</span>' +
              '<div class="ff-tx-cat-text">' +
                '<div class="ff-tx-title">' + esc(catName) + renderNewBadgeHtml(tx) + '</div>' +
                '<div class="ff-tx-sub">' + esc(dateText) + ' · ' + esc(accName) + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="ff-tx-card-amt">' +
              formatTxNominalHtml(tx) +
              '<div>' + renderTxTypePill(tx) + '</div>' +
            '</div>' +
          '</div>' +
          (noteText || refText
            ? '<div class="ff-tx-card-note">' +
                (noteText ? esc(noteText) : '') +
                (noteText && refText ? ' · ' : '') +
                (refText ? '<span>Ref: ' + esc(refText) + '</span>' : '') +
              '</div>'
            : '') +
          '<div class="ff-tx-card-actions ff-no-print">' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="edit-tx" data-id="' + esc(txId) + '"' + transferAttr + '>Edit</button>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-danger-ghost" data-action="delete-tx" data-id="' + esc(txId) + '"' + transferAttr + '>Hapus</button>' +
          '</div>' +
        '</article>'
      );
    }

    return (
      '<div class="ff-table-wrap ff-desktop-only">' +
        '<table class="ff-table">' +
          '<thead>' +
            '<tr>' +
              '<th>Tanggal</th>' +
              '<th>Kategori &amp; Catatan</th>' +
              '<th>Akun</th>' +
              '<th>Tipe</th>' +
              '<th class="ff-text-right">Nominal</th>' +
              '<th class="ff-text-right ff-no-print">Aksi</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + tableRowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +
      '<div class="ff-tx-card-list ff-mobile-only">' + mobileCardsHtml + '</div>'
    );
  }

  function renderPaginationHtml(page, totalPages, totalRows, actionName, opts) {
    var safeTotalPages = Math.max(1, toNum(totalPages, 1));
    var safePage = Math.min(Math.max(1, toNum(page, 1)), safeTotalPages);
    var safeRows = Math.max(0, toNum(totalRows, 0));
    var prevDisabled = safePage <= 1 ? ' disabled' : '';
    var nextDisabled = safePage >= safeTotalPages ? ' disabled' : '';
    var sizeSelectHtml = '';
    if (opts && Array.isArray(opts.pageSizeOptions) && opts.pageSizeOptions.length > 0) {
      var selectId = String(opts.pageSizeSelectId || 'historyPageSizeSelect');
      var currentSize = toNum(opts.pageSize, opts.pageSizeOptions[0]);
      var optionsHtml = '';
      for (var i = 0; i < opts.pageSizeOptions.length; i++) {
        var optVal = opts.pageSizeOptions[i];
        optionsHtml += '<option value="' + esc(optVal) + '"' + (optVal === currentSize ? ' selected' : '') + '>' + esc(optVal) + '</option>';
      }
      sizeSelectHtml = (
        '<div class="ff-page-size-wrap">' +
          '<label for="' + esc(selectId) + '" class="ff-page-size-label">Tampilkan</label>' +
          '<select id="' + esc(selectId) + '" class="ff-select ff-page-size-select" data-action="' + esc(opts.pageSizeAction || 'history-page-size') + '" aria-label="Jumlah data per halaman">' +
            optionsHtml +
          '</select>' +
          '<span class="ff-page-size-label">data</span>' +
        '</div>'
      );
    }
    return (
      '<div class="ff-pagination ff-no-print' + (sizeSelectHtml ? ' ff-pagination-with-size' : '') + '">' +
        sizeSelectHtml +
        '<div class="ff-pagination-nav">' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="' + esc(actionName) + '" data-page="' + (safePage - 1) + '"' + prevDisabled + '>&larr; Prev</button>' +
          '<span class="ff-page-info">Hal ' + safePage + ' dari ' + safeTotalPages +
            ' <span class="ff-muted">(' + safeRows + ' data)</span></span>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="' + esc(actionName) + '" data-page="' + (safePage + 1) + '"' + nextDisabled + '>Next &rarr;</button>' +
        '</div>' +
      '</div>'
    );
  }

  /* =========================================================================
   * 2. DASHBOARD (FF.renderDashboard)
   * ========================================================================= */

  function renderDashHealthGauge(canvasId, health) {
    destroyChart('dashHealthGauge');
    var canvas = document.getElementById(canvasId);
    if (!canvas) return;
    if (typeof window.Chart === 'undefined') {
      setChartUnavailable(canvas, 'Gauge membutuhkan Chart.js.');
      return;
    }
    clearChartUnavailable(canvas);

    var palette = getChartThemePalette();
    var ctx = canvas.getContext('2d');
    var val = health.score;
    var rem = Math.max(0, 100 - val);

    FF.charts.dashHealthGauge = new window.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: [health.label, 'Sisa'],
        datasets: [{
          data: [val, rem],
          backgroundColor: [health.color, palette.gaugeTrack],
          borderWidth: 0,
          hoverOffset: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        rotation: -90,
        circumference: 180,
        cutout: '76%',
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: true,
            callbacks: {
              label: function (context) {
                return context.label + ': ' + Math.round(context.parsed) + ' / 100';
              }
            }
          }
        }
      }
    });
  }

  function renderDashDailyCashflowChart(canvasId, ym, txItems, mode) {
    destroyChart('dashDailyCashflow');
    var canvas = document.getElementById(canvasId);
    if (!canvas) return;
    if (typeof window.Chart === 'undefined') {
      setChartUnavailable(canvas, 'Grafik arus kas membutuhkan Chart.js (periksa koneksi CDN).');
      return;
    }
    clearChartUnavailable(canvas);

    var palette = getChartThemePalette();
    var series = buildDailyCashflowSeries(txItems, ym);
    var activeMode = mode || 'all';
    var datasets = [];

    if (activeMode === 'all' || activeMode === 'income') {
      datasets.push({
        type: 'bar',
        label: 'Income',
        data: series.income,
        backgroundColor: 'rgba(16, 185, 129, 0.78)',
        borderColor: '#10b981',
        borderWidth: 1,
        borderRadius: 4,
        maxBarThickness: 16
      });
    }

    if (activeMode === 'all' || activeMode === 'expense') {
      datasets.push({
        type: 'bar',
        label: 'Expense',
        data: series.expense,
        backgroundColor: 'rgba(244, 63, 94, 0.75)',
        borderColor: '#f43f5e',
        borderWidth: 1,
        borderRadius: 4,
        maxBarThickness: 16
      });
    }

    if (activeMode === 'all' || activeMode === 'net') {
      datasets.push({
        type: 'line',
        label: 'Net',
        data: series.net,
        borderColor: palette.dark ? '#818cf8' : '#4f46e5',
        backgroundColor: activeMode === 'net' ? 'rgba(99, 102, 241, 0.18)' : 'rgba(99, 102, 241, 0.08)',
        borderWidth: 2.2,
        pointRadius: activeMode === 'net' ? 3 : 2,
        pointHoverRadius: 5,
        tension: 0.32,
        fill: activeMode === 'net'
      });
    }

    var ctx = canvas.getContext('2d');
    FF.charts.dashDailyCashflow = new window.Chart(ctx, {
      type: activeMode === 'net' ? 'line' : 'bar',
      data: {
        labels: series.labels,
        datasets: datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            display: activeMode === 'all',
            position: 'top',
            labels: {
              boxWidth: 12,
              usePointStyle: true,
              color: palette.text
            }
          },
          tooltip: {
            callbacks: {
              title: function (items) {
                if (!items || !items.length) return '';
                var idx = items[0].dataIndex;
                return fmtDateShort(series.fullDates[idx] || '');
              },
              label: function (context) {
                return context.dataset.label + ': ' + fmtRp(context.parsed.y);
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              maxTicksLimit: 16,
              font: { size: 11 },
              color: palette.text
            }
          },
          y: {
            suggestedMin: 0,
            suggestedMax: activeMode === 'net' ? 0 : undefined,
            grid: {
              color: function (ctxGrid) {
                return ctxGrid.tick && ctxGrid.tick.value === 0 ? palette.zeroGrid : palette.grid;
              }
            },
            ticks: {
              font: { size: 11 },
              color: palette.text,
              callback: function (value) {
                return fmtShortRp(value);
              }
            }
          }
        }
      }
    });
  }

  function renderDashExpenseDonut(canvasId, categories) {
    destroyChart('dashExpenseDonut');
    var canvas = document.getElementById(canvasId);
    if (!canvas || !categories || categories.length === 0) return;
    if (typeof window.Chart === 'undefined') {
      setChartUnavailable(canvas, 'Grafik donut membutuhkan Chart.js.');
      return;
    }
    clearChartUnavailable(canvas);

    var palette = getChartThemePalette();
    var ctx = canvas.getContext('2d');
    FF.charts.dashExpenseDonut = new window.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: categories.map(function (c) { return c.nama_kategori; }),
        datasets: [{
          data: categories.map(function (c) { return c.nominal; }),
          backgroundColor: categories.map(function (c) { return c.warna_hex; }),
          borderWidth: 2,
          borderColor: palette.donutBorder,
          hoverOffset: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (context) {
                var item = categories[context.dataIndex];
                var pctText = item ? fmtPct(item.persen_pct, { decimals: 1, showPlus: false }) : '';
                return context.label + ': ' + fmtRp(context.parsed) + (pctText ? ' (' + pctText + ')' : '');
              }
            }
          }
        }
      }
    });
  }

  function renderDashboardBillsHtml() {
    var rawBills = Array.isArray(FF.state.tagihan_rutin) ? FF.state.tagihan_rutin : [];
    var activeBills = rawBills.filter(isActiveRecord).slice();

    if (activeBills.length === 0) {
      return '<div class="ff-empty-state"><p>Tidak ada tagihan</p></div>';
    }

    activeBills.sort(function (a, b) {
      var aPaid = isBillPaid(a) ? 1 : 0;
      var bPaid = isBillPaid(b) ? 1 : 0;
      if (aPaid !== bPaid) return aPaid - bPaid;
      return toNum(a.Sisa_Hari, 999) - toNum(b.Sisa_Hari, 999);
    });

    var shown = activeBills.slice(0, 6);
    var html = '<div class="ff-list-stack">';

    for (var i = 0; i < shown.length; i++) {
      var bill = shown[i];
      var isPaid = isBillPaid(bill);
      var jenisLabel = String(bill.Jenis || '') === 'CC_PayLater' ? 'CC/PayLater' : 'Rutin';
      var jenisCls = String(bill.Jenis || '') === 'CC_PayLater' ? 'ff-pill-cc' : 'ff-pill-rutin';
      var dueHtml = '';

      if (!isPaid && typeof FF.formatDueBadge === 'function') {
        var due = FF.formatDueBadge(bill);
        if (due && due.show) {
          var isOverdue = Boolean(due.overdue) || toNum(due.sisaHari, toNum(bill.Sisa_Hari, 0)) < 0;
          var dueTone = String(due.tone || (isOverdue ? 'danger' : 'warning'))
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, '') || 'warning';
          var dueCls = String(due.cls || '').trim();
          dueHtml = (
            '<span class="ff-badge ff-due-badge ff-tone-' + esc(dueTone) +
            (isOverdue ? ' is-overdue' : '') +
            (dueCls ? ' ' + esc(dueCls) : '') + '">' +
              esc(due.text) +
            '</span>'
          );
        }
      }

      html += (
        '<div class="ff-bill-item' + (isPaid ? ' is-paid' : '') + '">' +
          '<div class="ff-bill-main">' +
            '<div class="ff-bill-title-row">' +
              '<span class="ff-item-title">' + esc(bill.Nama_Tagihan || '-') + '</span>' +
              '<span class="ff-pill ' + jenisCls + '">' + esc(jenisLabel) + '</span>' +
              dueHtml +
            '</div>' +
            '<div class="ff-item-sub">' +
              'Jatuh tempo: ' + esc(fmtDueDateText(bill.Tgl_Jatuh_Tempo)) +
              (bill.Frekuensi ? ' · ' + esc(bill.Frekuensi) : '') +
              (bill.ID_Akun_Default ? ' · ' + esc(getAccountName(bill.ID_Akun_Default)) : '') +
            '</div>' +
          '</div>' +
          '<div class="ff-bill-side">' +
            '<div class="ff-item-amount">' + esc(fmtRp(bill.Nominal)) + '</div>' +
            (isPaid
              ? '<span class="ff-badge ff-badge-paid">Lunas</span>'
              : '<button type="button" class="ff-btn ff-btn-xs ff-btn-primary" data-action="pay-bill" data-id="' + esc(bill.ID_Tagihan) + '">Bayar</button>') +
          '</div>' +
        '</div>'
      );
    }

    html += '</div>';
    if (activeBills.length > shown.length) {
      html += (
        '<div class="ff-card-footer">' +
          '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goto-view" data-view="bills">Lihat semua tagihan (' + activeBills.length + ')</button>' +
        '</div>'
      );
    }
    return html;
  }

  function renderDashboardGoalsHtml() {
    var rawGoals = Array.isArray(FF.state.goals_tabungan) ? FF.state.goals_tabungan : [];
    var activeGoals = rawGoals.filter(isActiveRecord);

    if (activeGoals.length === 0) {
      return (
        '<div class="ff-empty-state">' +
          '<p>Belum ada target aktif</p>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-primary" data-action="new-goal">+ Buat Target</button>' +
        '</div>'
      );
    }

    var shown = activeGoals.slice(0, 5);
    var html = '<div class="ff-list-stack">';

    for (var i = 0; i < shown.length; i++) {
      var g = shown[i];
      var terkumpul = Math.max(0, toZeroNum(g.Nominal_Terkumpul));
      var target = Math.max(0, toZeroNum(g.Nominal_Target));
      var pct = g.Progres_Pct !== undefined && g.Progres_Pct !== null && g.Progres_Pct !== ''
        ? toZeroNum(g.Progres_Pct)
        : (target > 0 ? (terkumpul / target) * 100 : 0);
      var barWidth = Math.max(0, Math.min(100, pct));
      var isDone = pct >= 100 || (target > 0 && terkumpul >= target);
      var dueYm = String(g.Tenggat_Bulan_Tahun || '').trim().slice(0, 7);
      var curYm = todayWita().slice(0, 7);
      var isPastDue = Boolean(dueYm && /^\d{4}-\d{2}$/.test(dueYm) && dueYm < curYm);
      var goalBadge = isDone
        ? (isPastDue
            ? ' <span class="ff-badge ff-badge-paid">Tercapai · Lewat tenggat</span>'
            : ' <span class="ff-badge ff-badge-paid">Tercapai</span>')
        : (isPastDue ? ' <span class="ff-badge ff-due-badge ff-tone-danger is-overdue">Lewat tenggat</span>' : '');

      html += (
        '<div class="ff-goal-item">' +
          '<div class="ff-goal-top">' +
            '<div class="ff-goal-info">' +
              '<div class="ff-item-title">' + esc(g.Nama_Goal || '-') + goalBadge + '</div>' +
              '<div class="ff-item-sub">' +
                'Tenggat: ' + esc(fmtGoalDeadline(g.Tenggat_Bulan_Tahun)) +
                (g.ID_Akun_Terkait ? ' · ' + esc(getAccountName(g.ID_Akun_Terkait)) : '') +
              '</div>' +
            '</div>' +
            '<button type="button" class="ff-btn ff-btn-sm ff-btn-icon ff-btn-primary" data-action="goal-add" data-id="' + esc(g.ID_Goal) + '" title="Tambah dana target" aria-label="Tambah dana ' + esc(g.Nama_Goal || 'target') + '">+</button>' +
          '</div>' +
          '<div class="ff-progress-track">' +
            '<div class="ff-progress-fill' + (isDone ? ' is-done' : '') + '" style="width:' + barWidth.toFixed(1) + '%"></div>' +
          '</div>' +
          '<div class="ff-goal-meta">' +
            '<span>' + esc(fmtRp(terkumpul)) + ' / ' + esc(fmtRp(target)) + '</span>' +
            '<strong>' + esc(fmtPct(pct, { decimals: 1, showPlus: false })) + '</strong>' +
          '</div>' +
        '</div>'
      );
    }

    html += '</div>';
    if (activeGoals.length > shown.length) {
      html += (
        '<div class="ff-card-footer">' +
          '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goto-view" data-view="goals">Lihat semua target (' + activeGoals.length + ')</button>' +
        '</div>'
      );
    }
    return html;
  }

  function renderDashboardRecentTxHtml(txList) {
    var active = (Array.isArray(txList) ? txList : []).filter(isActiveRecord).slice();
    if (active.length === 0) {
      return '<div class="ff-empty-state"><p>Belum ada transaksi bulan ini.</p></div>';
    }

    active.sort(function (a, b) {
      var cmpDate = toWitaYmd(b.Tanggal).localeCompare(toWitaYmd(a.Tanggal));
      if (cmpDate !== 0) return cmpDate;
      var cmpUpd = String(b.Updated_At || '').localeCompare(String(a.Updated_At || ''));
      if (cmpUpd !== 0) return cmpUpd;
      return String(b.ID_Transaksi || '').localeCompare(String(a.ID_Transaksi || ''));
    });

    var shown = active.slice(0, 7);
    var html = '<div class="ff-list-stack">';

    for (var i = 0; i < shown.length; i++) {
      var tx = shown[i];
      var catName = String(tx.Kategori || '-');
      var meta = getCategoryMeta(catName);
      var title = String(tx.Catatan || '').trim() || catName;
      var subParts = [esc(catName), esc(getAccountName(tx.ID_Akun)), esc(fmtDateShort(tx.Tanggal))];
      var badgeTag = '';
      if (isTransferTx(tx)) {
        badgeTag = ' <span class="ff-pill ff-pill-transfer">Transfer</span>';
      } else if (isAdjustmentTx(tx)) {
        badgeTag = ' <span class="ff-pill ff-pill-adjust">Penyesuaian</span>';
      }

      html += (
        '<div class="ff-recent-tx-item">' +
          '<span class="ff-cat-dot" style="background:' + esc(meta.Warna_Hex) + '">' + esc(meta.Ikon_Huruf) + '</span>' +
          '<div class="ff-recent-tx-main">' +
            '<div class="ff-item-title">' + esc(title) + renderNewBadgeHtml(tx) + badgeTag + '</div>' +
            '<div class="ff-item-sub">' + subParts.join(' · ') + '</div>' +
          '</div>' +
          '<div class="ff-recent-tx-amt">' + formatTxNominalHtml(tx) + '</div>' +
        '</div>'
      );
    }

    html += '</div>';
    return html;
  }

  function renderDashboardAccountsHtml() {
    var accounts = (Array.isArray(FF.state.master_akun) ? FF.state.master_akun : [])
      .filter(isActiveRecord)
      .slice()
      .sort(function (a, b) {
        return Math.abs(toZeroNum(b.Saldo_Saat_Ini)) - Math.abs(toZeroNum(a.Saldo_Saat_Ini));
      });

    if (accounts.length === 0) {
      return '<div class="ff-empty-state"><p>Belum ada akun aktif.</p></div>';
    }

    var shown = accounts.slice(0, 6);
    var html = '<div class="ff-list-stack">';
    for (var i = 0; i < shown.length; i++) {
      var acc = shown[i];
      var bal = toZeroNum(acc.Saldo_Saat_Ini);
      html += (
        '<div class="ff-acc-mini-item">' +
          '<div>' +
            '<div class="ff-item-title">' + esc(acc.Nama_Akun || '-') + '</div>' +
            '<div class="ff-item-sub">' + esc(acc.Tipe || '-') + ' · Porsi ' + esc(fmtPct(acc.Porsi_Pct, { decimals: 1, showPlus: false })) + '</div>' +
          '</div>' +
          '<div class="ff-item-amount ' + (bal < 0 ? 'ff-amt-expense' : '') + '">' + esc(fmtRp(bal)) + '</div>' +
        '</div>'
      );
    }
    html += '</div>';
    if (accounts.length > shown.length) {
      html += (
        '<div class="ff-card-footer">' +
          '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goto-view" data-view="accounts">Lihat semua akun (' + accounts.length + ')</button>' +
        '</div>'
      );
    }
    return html;
  }

  function renderDashboardTopCategoriesHtml(categories) {
    if (!categories || categories.length === 0) {
      return '<div class="ff-empty-state"><p>Belum ada pengeluaran bulan ini.</p></div>';
    }
    var shown = categories.slice(0, 6);
    var html = '<div class="ff-cat-breakdown-list">';
    for (var i = 0; i < shown.length; i++) {
      var c = shown[i];
      var barW = Math.max(0, Math.min(100, toZeroNum(c.persen_pct)));
      html += (
        '<div class="ff-cat-row">' +
          '<div class="ff-cat-row-head">' +
            '<span class="ff-cat-dot ff-cat-dot-sm" style="background:' + esc(c.warna_hex) + '">' + esc(c.ikon_huruf) + '</span>' +
            '<span class="ff-cat-row-name">' + esc(c.nama_kategori) + '</span>' +
            '<span class="ff-cat-row-pct">' + esc(fmtPct(c.persen_pct, { decimals: 1, showPlus: false })) + '</span>' +
            '<strong class="ff-cat-row-val">' + esc(fmtRp(c.nominal)) + '</strong>' +
          '</div>' +
          '<div class="ff-progress-track ff-progress-thin">' +
            '<div class="ff-progress-fill" style="width:' + barW.toFixed(1) + '%;background:' + esc(c.warna_hex) + '"></div>' +
          '</div>' +
        '</div>'
      );
    }
    html += '</div>';
    return html;
  }

  function renderDashboardInsightsHtml() {
    var insights = Array.isArray(FF.state.ai_insights) ? FF.state.ai_insights : [];
    if (insights.length === 0) {
      return '<div class="ff-empty-state ff-empty-compact"><p>Belum ada insight untuk bulan ini.</p></div>';
    }
    var iconMap = { flame: '🔥', bulb: '💡', target: '🎯' };
    var html = '<ul class="ff-insight-list">';
    for (var i = 0; i < insights.length; i++) {
      var item = insights[i] || {};
      var rawIcon = String(item.icon || '💡');
      var dispIcon = iconMap[rawIcon.toLowerCase()] || rawIcon;
      html += (
        '<li class="ff-insight-item">' +
          '<span class="ff-insight-icon" aria-hidden="true">' + esc(dispIcon) + '</span>' +
          '<span class="ff-insight-text">' + esc(item.text || '') + '</span>' +
        '</li>'
      );
    }
    html += '</ul>';
    return html;
  }

  function bindDashboardEvents(container) {
    if (!container || container.dataset.dashBound === '1') return;
    container.dataset.dashBound = '1';

    container.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action="dash-cashflow-mode"]') : null;
      if (!btn || !container.contains(btn)) return;
      var mode = btn.getAttribute('data-mode') || 'all';
      FF.state.dashCashflowMode = mode;

      var allBtns = container.querySelectorAll('[data-action="dash-cashflow-mode"]');
      for (var i = 0; i < allBtns.length; i++) {
        var active = allBtns[i].getAttribute('data-mode') === mode;
        allBtns[i].classList.toggle('is-active', active);
        allBtns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
      }

      var txList = Array.isArray(FF.state.log_transaksi_bulan_ini) ? FF.state.log_transaksi_bulan_ini : [];
      renderDashDailyCashflowChart('dashDailyCashflowChart', getActiveMonth(), txList, mode);
    });
  }

  function renderDashboard(containerArg) {
    ensureStateDefaults();
    var container = getContainer(containerArg, 'view-dashboard');
    if (!container) return;

    var kpi = (FF.state.dashboard_kpi && typeof FF.state.dashboard_kpi === 'object')
      ? FF.state.dashboard_kpi
      : {};
    var activeYm = getActiveMonth();
    var monthLabel = fmtMonthLabel(activeYm, false);
    var txBulanIni = Array.isArray(FF.state.log_transaksi_bulan_ini)
      ? FF.state.log_transaksi_bulan_ini
      : [];
    var categories = normalizeExpenseCategories(FF.state.pengeluaran_kategori, txBulanIni);
    var health = getHealthStatus(kpi.skor_kesehatan);
    var cashflowMode = FF.state.dashCashflowMode || 'all';

    // Total tagihan pending: gunakan langsung dashboard_kpi.total_tagihan_pending
    // tanpa menjumlahkan ulang total_kewajiban_cc di atas tagihan CC_PayLater.
    var totalCcPending = toZeroNum(kpi.total_tagihan_cc_pending);
    var totalRutinPending = toZeroNum(kpi.total_tagihan_rutin_pending);
    var hasTotalTagihan = kpi.total_tagihan_pending !== undefined &&
      kpi.total_tagihan_pending !== null &&
      kpi.total_tagihan_pending !== '';
    var totalTagihanPending = hasTotalTagihan
      ? toZeroNum(kpi.total_tagihan_pending)
      : (totalCcPending + totalRutinPending);

    var deltaIncomeVal = toZeroNum(kpi.delta_pemasukan_pct);
    var deltaExpenseVal = toZeroNum(kpi.delta_pengeluaran_pct);
    var deltaSavePoin = toZeroNum(kpi.delta_rasio_tabungan_poin);
    var deltaSaveDisp = Math.round(deltaSavePoin * 10) === 0 ? 0 : deltaSavePoin;
    var surplusVal = toZeroNum(kpi.surplus_bulan_ini);

    var deltaIncomeCls = deltaIncomeVal >= 0 ? 'is-good' : 'is-bad';
    var deltaExpenseCls = deltaExpenseVal <= 0 ? 'is-good' : 'is-bad';
    var deltaSaveCls = deltaSaveDisp >= 0 ? 'is-good' : 'is-bad';
    var deltaSaveSign = deltaSaveDisp > 0 ? '+' : '';

    var tagihanBodyHtml = totalTagihanPending <= 0
      ? (
          '<div class="ff-kpi-val ff-amt-income">' + esc(fmtRp(0)) + '</div>' +
          '<div class="ff-kpi-sub ff-kpi-all-paid">Semua tagihan lunas!</div>'
        )
      : (
          '<div class="ff-kpi-val ff-amt-warning">' + esc(fmtRp(totalTagihanPending)) + '</div>' +
          '<div class="ff-kpi-breakdown">' +
            '<span>CC/PayLater: <strong>' + esc(fmtRp(totalCcPending)) + '</strong></span>' +
            '<span>Rutin: <strong>' + esc(fmtRp(totalRutinPending)) + '</strong></span>' +
          '</div>'
        );

    container.innerHTML = (
      '<section class="ff-view-header">' +
        '<div>' +
          '<h2 class="ff-view-title">Dashboard Keuangan</h2>' +
          '<p class="ff-view-sub">Periode aktif: ' + esc(monthLabel) +
            ' · ' + esc(toZeroNum(kpi.jumlah_transaksi_bulan_ini)) + ' transaksi</p>' +
        '</div>' +
        '<div class="ff-header-actions">' +
          '<button type="button" class="ff-btn ff-btn-primary" data-action="new-tx">+ Tambah Transaksi</button>' +
        '</div>' +
      '</section>' +

      /* KPI Baris 1: Posisi Kekayaan */
      '<div class="ff-kpi-grid ff-kpi-grid-4">' +
        '<article class="ff-kpi-card ff-kpi-primary">' +
          '<div class="ff-kpi-label">Nilai Kekayaan Bersih</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(kpi.nilai_kekayaan)) + '</div>' +
          '<div class="ff-kpi-sub">Total aset dikurangi kewajiban CC</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Saldo Non-Utang</div>' +
          '<div class="ff-kpi-val">' + esc(fmtRp(kpi.total_saldo_non_utang)) + '</div>' +
          '<div class="ff-kpi-sub">Kas, bank &amp; dompet aktif</div>' +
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

      /* KPI Baris 2: Performa Bulan Ini & Tagihan Pending */
      '<div class="ff-kpi-grid ff-kpi-grid-4">' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Pemasukan Bulan Ini</div>' +
          '<div class="ff-kpi-val ff-amt-income">' + esc(fmtRp(kpi.pemasukan_bulan_ini)) + '</div>' +
          '<div class="ff-kpi-sub">' +
            '<span class="ff-delta ' + deltaIncomeCls + '">' + esc(fmtPct(deltaIncomeVal, { decimals: 1, showPlus: true })) + '</span>' +
            ' vs bulan lalu (' + esc(fmtRp(kpi.pemasukan_bulan_lalu)) + ')' +
          '</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Pengeluaran Bulan Ini</div>' +
          '<div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(kpi.pengeluaran_bulan_ini)) + '</div>' +
          '<div class="ff-kpi-sub">' +
            '<span class="ff-delta ' + deltaExpenseCls + '">' + esc(fmtPct(deltaExpenseVal, { decimals: 1, showPlus: true })) + '</span>' +
            ' vs bulan lalu (' + esc(fmtRp(kpi.pengeluaran_bulan_lalu)) + ')' +
          '</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">' + (surplusVal >= 0 ? 'Surplus Bulan Ini' : 'Defisit Bulan Ini') + '</div>' +
          '<div class="ff-kpi-val ' + (surplusVal >= 0 ? 'ff-amt-income' : 'ff-amt-expense') + '">' + esc(fmtRp(surplusVal)) + '</div>' +
          '<div class="ff-kpi-sub">' +
            'Rasio tabungan <strong>' + esc(fmtPct(kpi.rasio_tabungan_pct, { decimals: 1, showPlus: false })) + '</strong> · ' +
            '<span class="ff-delta ' + deltaSaveCls + '">' + esc(deltaSaveSign + deltaSaveDisp.toFixed(1) + ' poin') + '</span>' +
            ' (lalu: ' + esc(fmtPct(kpi.rasio_tabungan_bulan_lalu_pct, { decimals: 1, showPlus: false })) + ')' +
          '</div>' +
        '</article>' +
        '<article class="ff-kpi-card" id="dashTotalBillsKpiCard">' +
          '<div class="ff-kpi-label">Total Tagihan Pending</div>' +
          tagihanBodyHtml +
        '</article>' +
      '</div>' +

      /* Baris Grafik: Arus Kas Harian + Gauge Status Keuangan */
      '<div class="ff-grid-main-side">' +
        '<article class="ff-card" id="dashCashflowCard">' +
          '<div class="ff-card-head">' +
            '<div>' +
              '<h3 class="ff-card-title">Arus Kas Harian (' + esc(fmtMonthLabel(activeYm, true)) + ')</h3>' +
              '<p class="ff-card-sub">Mengecualikan Transfer &amp; Penyesuaian Saldo</p>' +
            '</div>' +
            '<div class="ff-seg-group" role="group" aria-label="Toggle seri arus kas harian">' +
              '<button type="button" class="ff-seg-btn' + (cashflowMode === 'all' ? ' is-active' : '') + '" data-action="dash-cashflow-mode" data-mode="all" aria-pressed="' + (cashflowMode === 'all' ? 'true' : 'false') + '">Semua</button>' +
              '<button type="button" class="ff-seg-btn' + (cashflowMode === 'income' ? ' is-active' : '') + '" data-action="dash-cashflow-mode" data-mode="income" aria-pressed="' + (cashflowMode === 'income' ? 'true' : 'false') + '">Income</button>' +
              '<button type="button" class="ff-seg-btn' + (cashflowMode === 'expense' ? ' is-active' : '') + '" data-action="dash-cashflow-mode" data-mode="expense" aria-pressed="' + (cashflowMode === 'expense' ? 'true' : 'false') + '">Expense</button>' +
              '<button type="button" class="ff-seg-btn' + (cashflowMode === 'net' ? ' is-active' : '') + '" data-action="dash-cashflow-mode" data-mode="net" aria-pressed="' + (cashflowMode === 'net' ? 'true' : 'false') + '">Net</button>' +
            '</div>' +
          '</div>' +
          '<div class="ff-chart-box" style="position:relative;height:270px;width:100%;">' +
            '<canvas id="dashDailyCashflowChart"></canvas>' +
          '</div>' +
        '</article>' +

        '<article class="ff-card ff-health-card">' +
          '<div class="ff-card-head">' +
            '<h3 class="ff-card-title">Status Keuangan</h3>' +
            '<span class="ff-health-badge ' + esc(health.cls) + '">' + esc(health.label) + '</span>' +
          '</div>' +
          '<div class="ff-gauge-wrap">' +
            '<div class="ff-chart-box" style="position:relative;height:155px;width:100%;">' +
              '<canvas id="dashHealthGauge"></canvas>' +
            '</div>' +
            '<div class="ff-gauge-center">' +
              '<div class="ff-gauge-score" style="color:' + esc(health.color) + '">' + esc(Math.round(health.score)) + '</div>' +
              '<div class="ff-gauge-label">Skor dari 100</div>' +
            '</div>' +
          '</div>' +
          '<div class="ff-threshold-hint">' +
            'Healthy &ge; ' + esc(health.healthyMin) + ' · Warning &ge; ' + esc(health.warningMin) +
          '</div>' +
          '<div class="ff-insights-block">' +
            '<h4 class="ff-sub-title">AI Insights</h4>' +
            renderDashboardInsightsHtml() +
          '</div>' +
        '</article>' +
      '</div>' +

      /* Baris Tengah: Donut & Top Pengeluaran + Akun Aktif */
      '<div class="ff-grid-2">' +
        '<article class="ff-card">' +
          '<div class="ff-card-head">' +
            '<div>' +
              '<h3 class="ff-card-title">Distribusi &amp; Top Pengeluaran</h3>' +
              '<p class="ff-card-sub">Mengecualikan Transfer &amp; Penyesuaian Saldo</p>' +
            '</div>' +
          '</div>' +
          (categories.length > 0
            ? '<div class="ff-donut-layout">' +
                '<div class="ff-chart-box ff-donut-box" style="position:relative;height:210px;width:100%;">' +
                  '<canvas id="dashExpenseDonutChart"></canvas>' +
                '</div>' +
                '<div class="ff-donut-list">' + renderDashboardTopCategoriesHtml(categories) + '</div>' +
              '</div>'
            : '<div class="ff-empty-state"><p>Belum ada pengeluaran bulan ini.</p></div>') +
        '</article>' +

        '<article class="ff-card">' +
          '<div class="ff-card-head">' +
            '<h3 class="ff-card-title">Ringkasan Akun Aktif</h3>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goto-view" data-view="accounts">Kelola Akun</button>' +
          '</div>' +
          renderDashboardAccountsHtml() +
        '</article>' +
      '</div>' +

      /* Baris Bawah: Tagihan Mendatang + Target Tabungan */
      '<div class="ff-grid-2">' +
        '<article class="ff-card" id="dashBillsCard">' +
          '<div class="ff-card-head">' +
            '<h3 class="ff-card-title">Tagihan Mendatang</h3>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goto-view" data-view="bills">Semua</button>' +
          '</div>' +
          renderDashboardBillsHtml() +
        '</article>' +

        '<article class="ff-card" id="dashGoalsCard">' +
          '<div class="ff-card-head">' +
            '<h3 class="ff-card-title">Target Tabungan</h3>' +
            '<button type="button" class="ff-btn ff-btn-xs ff-btn-outline" data-action="new-goal">+ Buat Target</button>' +
          '</div>' +
          renderDashboardGoalsHtml() +
        '</article>' +
      '</div>' +

      /* Transaksi Terbaru */
      '<article class="ff-card" id="dashRecentTxCard">' +
        '<div class="ff-card-head">' +
          '<h3 class="ff-card-title">Transaksi Terbaru</h3>' +
          '<button type="button" class="ff-btn ff-btn-xs ff-btn-ghost" data-action="goto-view" data-view="history">Lihat semua</button>' +
        '</div>' +
        renderDashboardRecentTxHtml(txBulanIni) +
      '</article>'
    );

    bindDashboardEvents(container);
    renderDashHealthGauge('dashHealthGauge', health);
    renderDashDailyCashflowChart('dashDailyCashflowChart', activeYm, txBulanIni, cashflowMode);
    if (categories.length > 0) {
      renderDashExpenseDonut('dashExpenseDonutChart', categories);
    } else {
      destroyChart('dashExpenseDonut');
    }
  }

  /* =========================================================================
   * 3. RIWAYAT TRANSAKSI (FF.renderHistory — ASYNC)
   * ========================================================================= */

  function ensureHistoryShell(container) {
    var existing = container.querySelector('#historyShell');
    if (existing) return existing;

    container.innerHTML = (
      '<div id="historyShell">' +
        '<section class="ff-view-header">' +
          '<div>' +
            '<h2 class="ff-view-title">Riwayat Transaksi</h2>' +
            '<p class="ff-view-sub">Cari, filter, ekspor CSV, dan kelola seluruh transaksi.</p>' +
          '</div>' +
          '<div class="ff-header-actions ff-no-print">' +
            '<button type="button" class="ff-btn ff-btn-outline" id="historyExportCsvBtn" data-action="history-export-csv">Export CSV</button>' +
            '<button type="button" class="ff-btn ff-btn-primary" data-action="new-tx">+ Tambah</button>' +
          '</div>' +
        '</section>' +

        '<div class="ff-card ff-filter-card ff-no-print">' +
          '<div class="ff-filter-row">' +
            '<div class="ff-search-wrap">' +
              '<input type="search" id="historySearchInput" class="ff-input" placeholder="Cari kategori, catatan, atau No_Ref..." autocomplete="off">' +
              '<button type="button" id="historySearchClear" class="ff-search-clear" data-action="history-clear-q" aria-label="Hapus pencarian" hidden>&times;</button>' +
            '</div>' +
            '<select id="historyMonthSelect" class="ff-select" aria-label="Filter bulan riwayat"></select>' +
          '</div>' +
          '<div class="ff-pill-group" id="historyFilterPills" role="group" aria-label="Filter tipe transaksi">' +
            '<button type="button" class="ff-filter-pill" data-action="history-filter-tipe" data-tipe="ALL">Semua</button>' +
            '<button type="button" class="ff-filter-pill" data-action="history-filter-tipe" data-tipe="INCOME">Pemasukan</button>' +
            '<button type="button" class="ff-filter-pill" data-action="history-filter-tipe" data-tipe="EXPENSE">Pengeluaran</button>' +
            '<button type="button" class="ff-filter-pill" data-action="history-filter-tipe" data-tipe="TRANSFER">Transfer</button>' +
          '</div>' +
        '</div>' +

        '<div class="ff-kpi-grid ff-kpi-grid-3" id="historySummary"></div>' +

        '<article class="ff-card">' +
          '<div id="historyTableMount"></div>' +
          '<div id="historyPagination"></div>' +
        '</article>' +
      '</div>'
    );

    var shell = container.querySelector('#historyShell');
    bindHistoryEvents(shell, container);
    return shell;
  }

  function syncHistoryControls(shell) {
    var filter = FF.state.riwayatFilter;
    var selectEl = shell.querySelector('#historyMonthSelect');
    if (selectEl) {
      var extra = filter.bulan && filter.bulan !== 'ALL' ? [filter.bulan] : [];
      var months = buildMonthOptions(extra);
      var optHtml = '<option value="ALL"' + (filter.bulan === 'ALL' ? ' selected' : '') + '>Semua Bulan</option>';
      for (var i = 0; i < months.length; i++) {
        var ym = months[i];
        optHtml += '<option value="' + esc(ym) + '"' + (filter.bulan === ym ? ' selected' : '') + '>' + esc(fmtMonthLabel(ym, false)) + '</option>';
      }
      selectEl.innerHTML = optHtml;
      selectEl.value = filter.bulan || 'ALL';
    }

    var searchEl = shell.querySelector('#historySearchInput');
    if (searchEl && document.activeElement !== searchEl && searchEl.value !== filter.q) {
      searchEl.value = filter.q || '';
    }

    var clearBtn = shell.querySelector('#historySearchClear');
    if (clearBtn) {
      clearBtn.hidden = !(filter.q && filter.q.length > 0);
    }

    var pills = shell.querySelectorAll('[data-action="history-filter-tipe"]');
    for (var j = 0; j < pills.length; j++) {
      var active = pills[j].getAttribute('data-tipe') === filter.tipe;
      pills[j].classList.toggle('is-active', active);
      pills[j].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function renderHistoryBody(shell, data, isLoading, errorMsg) {
    var sumEl = shell.querySelector('#historySummary');
    var tableEl = shell.querySelector('#historyTableMount');
    var pageEl = shell.querySelector('#historyPagination');

    var safeData = data || FF.state.riwayatData;
    var net = toZeroNum(safeData.sum_income) - toZeroNum(safeData.sum_expense);

    if (sumEl) {
      sumEl.innerHTML = (
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Pemasukan</div>' +
          '<div class="ff-kpi-val ff-amt-income">' + esc(fmtRp(safeData.sum_income)) + '</div>' +
          '<div class="ff-kpi-sub">Sesuai filter aktif</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Pengeluaran</div>' +
          '<div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(safeData.sum_expense)) + '</div>' +
          '<div class="ff-kpi-sub">Selisih: ' + esc(fmtRp(net)) + '</div>' +
        '</article>' +
        '<article class="ff-kpi-card">' +
          '<div class="ff-kpi-label">Total Baris</div>' +
          '<div class="ff-kpi-val">' + esc(toZeroNum(safeData.total_rows)) + '</div>' +
          '<div class="ff-kpi-sub">Menampilkan ' + esc((safeData.items || []).length) + ' baris di halaman ini</div>' +
        '</article>'
      );
    }

    if (isLoading) {
      if (tableEl) {
        tableEl.innerHTML = '<div class="ff-loading-state">Memuat riwayat transaksi...</div>';
      }
      if (pageEl) pageEl.innerHTML = '';
      return;
    }

    if (errorMsg) {
      if (tableEl) {
        tableEl.innerHTML = (
          '<div class="ff-error-state">' +
            '<p>' + esc(errorMsg) + '</p>' +
            '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="history-retry">Coba lagi</button>' +
          '</div>'
        );
      }
      if (pageEl) pageEl.innerHTML = '';
      return;
    }

    if (tableEl) {
      tableEl.innerHTML = renderTxTableAndCards(safeData.items, {
        emptyText: 'Tidak ada transaksi yang cocok dengan filter.',
        showResetBtn: true
      });
    }
    if (pageEl) {
      var activePageSize = sanitizeHistoryPageSize(
        (FF.state.riwayatFilter && FF.state.riwayatFilter.page_size) || safeData.page_size
      );
      pageEl.innerHTML = renderPaginationHtml(
        safeData.page,
        Math.max(1, safeData.total_pages),
        safeData.total_rows,
        'history-page',
        {
          pageSize: activePageSize,
          pageSizeOptions: HISTORY_PAGE_SIZE_OPTIONS,
          pageSizeSelectId: 'historyPageSizeSelect',
          pageSizeAction: 'history-page-size'
        }
      );
    }
  }

  async function loadAndRenderHistory(container) {
    ensureStateDefaults();
    var shell = ensureHistoryShell(container);
    syncHistoryControls(shell);

    var filter = FF.state.riwayatFilter;
    var pageSize = sanitizeHistoryPageSize(filter.page_size);
    filter.page_size = pageSize;
    var seq = ++historyReqSeq;
    renderHistoryBody(shell, FF.state.riwayatData, true, '');

    try {
      if (typeof FF.loadTransactions !== 'function') {
        throw new Error('Fungsi FF.loadTransactions tidak ditemukan.');
      }
      var res = await FF.loadTransactions({
        bulan: filter.bulan || 'ALL',
        tipe: filter.tipe || 'ALL',
        q: filter.q || '',
        page: Math.max(1, toNum(filter.page, 1)),
        page_size: pageSize
      });

      if (seq !== historyReqSeq) return;

      if (!res || res.status !== 'ok') {
        throw new Error((res && res.message) || 'Gagal memuat data riwayat transaksi.');
      }

      var normalized = normalizeTxListPayload(res, filter.page, pageSize);
      FF.state.riwayatData = normalized;
      FF.state.riwayatFilter.page = normalized.page;
      renderHistoryBody(shell, normalized, false, '');
    } catch (err) {
      if (seq !== historyReqSeq) return;
      renderHistoryBody(
        shell,
        FF.state.riwayatData,
        false,
        err && err.message ? err.message : 'Terjadi kesalahan saat memuat riwayat.'
      );
    }
  }

  async function exportHistoryCsv() {
    ensureStateDefaults();
    var filter = FF.state.riwayatFilter;
    var btn = document.getElementById('historyExportCsvBtn');
    var originalText = btn ? btn.textContent : 'Export CSV';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Mengekspor...';
    }

    try {
      var allData = await fetchAllTransactions({
        bulan: filter.bulan || 'ALL',
        tipe: filter.tipe || 'ALL',
        q: filter.q || ''
      });
      if (allData.items.length === 0) {
        notify('Tidak ada data transaksi untuk diekspor.', 'warning');
        return;
      }
      var headers = [
        'ID_Transaksi', 'Tanggal', 'Tipe', 'Kategori', 'Akun', 'ID_Akun',
        'Catatan', 'Nominal', 'Transfer_Group_ID', 'ID_Batch', 'No_Ref',
        'Status', 'Updated_At'
      ];
      var rows = allData.items.map(function (tx) {
        return [
          tx.ID_Transaksi || '',
          tx.Tanggal || '',
          tx.Tipe || '',
          tx.Kategori || '',
          getAccountName(tx.ID_Akun),
          tx.ID_Akun || '',
          tx.Catatan || '',
          toZeroNum(tx.Nominal),
          tx.Transfer_Group_ID || '',
          tx.ID_Batch || '',
          tx.No_Ref || '',
          tx.Status || '',
          tx.Updated_At || ''
        ];
      });
      var filename = 'launa-finance-pro-riwayat-' +
        safeFilenamePart(filter.bulan || 'ALL') + '-' +
        safeFilenamePart(filter.tipe || 'ALL') + '-' +
        todayWita() + '.csv';
      downloadCsv(filename, headers, rows);
      if (allData.truncated) {
        notify(
          'Diekspor ' + rows.length + ' baris (sebagian terpotong' +
            (allData.failed_page ? ' di halaman ' + allData.failed_page : ' karena batas halaman') + ').',
          'warning'
        );
      } else {
        notify('Berhasil mengekspor ' + rows.length + ' baris ke CSV.', 'success');
      }
    } catch (err) {
      notify(err && err.message ? err.message : 'Gagal mengekspor CSV.', 'error');
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }
  }

  function bindHistoryEvents(shell, container) {
    if (!shell || shell.dataset.historyBound === '1') return;
    shell.dataset.historyBound = '1';

    var searchEl = shell.querySelector('#historySearchInput');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        var val = searchEl.value.trim();
        var clearBtn = shell.querySelector('#historySearchClear');
        if (clearBtn) clearBtn.hidden = val.length === 0;
        clearTimeout(historySearchTimer);
        historySearchTimer = setTimeout(function () {
          FF.state.riwayatFilter.q = val;
          FF.state.riwayatFilter.page = 1;
          loadAndRenderHistory(container);
        }, 250);
      });

      searchEl.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          clearTimeout(historySearchTimer);
          FF.state.riwayatFilter.q = searchEl.value.trim();
          FF.state.riwayatFilter.page = 1;
          loadAndRenderHistory(container);
        }
      });
    }

    var monthEl = shell.querySelector('#historyMonthSelect');
    if (monthEl) {
      monthEl.addEventListener('change', function () {
        FF.state.riwayatFilter.bulan = monthEl.value || 'ALL';
        FF.state.riwayatFilter.page = 1;
        loadAndRenderHistory(container);
      });
    }

    shell.addEventListener('change', function (ev) {
      var target = ev.target;
      if (!target || !shell.contains(target)) return;
      if (target.id === 'historyPageSizeSelect' || target.getAttribute('data-action') === 'history-page-size') {
        var nextSize = sanitizeHistoryPageSize(target.value);
        FF.state.riwayatFilter.page_size = nextSize;
        FF.state.riwayatFilter.page = 1;
        persistHistoryPageSize(nextSize);
        loadAndRenderHistory(container);
      }
    });

    shell.addEventListener('click', function (ev) {
      var target = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
      if (!target || !shell.contains(target) || target.disabled) return;
      var action = target.getAttribute('data-action');

      if (action === 'history-filter-tipe') {
        var tipe = target.getAttribute('data-tipe') || 'ALL';
        FF.state.riwayatFilter.tipe = tipe;
        FF.state.riwayatFilter.page = 1;
        loadAndRenderHistory(container);
      } else if (action === 'history-page') {
        var nextPage = parseInt(target.getAttribute('data-page'), 10);
        if (!Number.isFinite(nextPage) || nextPage < 1) return;
        FF.state.riwayatFilter.page = nextPage;
        loadAndRenderHistory(container);
      } else if (action === 'history-clear-q') {
        clearTimeout(historySearchTimer);
        FF.state.riwayatFilter.q = '';
        FF.state.riwayatFilter.page = 1;
        if (searchEl) searchEl.value = '';
        loadAndRenderHistory(container);
      } else if (action === 'history-reset-filter') {
        clearTimeout(historySearchTimer);
        FF.state.riwayatFilter.bulan = 'ALL';
        FF.state.riwayatFilter.tipe = 'ALL';
        FF.state.riwayatFilter.q = '';
        FF.state.riwayatFilter.page = 1;
        if (searchEl) searchEl.value = '';
        loadAndRenderHistory(container);
      } else if (action === 'history-export-csv') {
        exportHistoryCsv();
      } else if (action === 'history-retry') {
        loadAndRenderHistory(container);
      }
    });
  }

  async function renderHistory(containerArg) {
    ensureStateDefaults();
    var container = getContainer(containerArg, 'view-history');
    if (!container) return;
    await loadAndRenderHistory(container);
  }

  /* =========================================================================
   * 4. LAPORAN KEUANGAN (FF.renderReport — ASYNC)
   * ========================================================================= */

  function ensureReportShell(container) {
    var existing = container.querySelector('#reportShell');
    if (existing) return existing;

    container.innerHTML = (
      '<div id="reportShell">' +
        '<section class="ff-view-header">' +
          '<div>' +
            '<h2 class="ff-view-title">Laporan Keuangan</h2>' +
            '<p class="ff-view-sub" id="reportPeriodSub">Ringkasan arus kas, tren 6 bulan &amp; rincian bulanan.</p>' +
          '</div>' +
          '<div class="ff-header-actions ff-no-print">' +
            '<select id="reportMonthSelect" class="ff-select" aria-label="Pilih bulan laporan"></select>' +
            '<button type="button" class="ff-btn ff-btn-outline" id="reportExportCsvBtn" data-action="report-export-csv">Export CSV</button>' +
            '<button type="button" class="ff-btn ff-btn-primary" id="reportPrintBtn" data-action="report-print">Cetak / PDF</button>' +
          '</div>' +
        '</section>' +

        '<div class="ff-kpi-grid ff-kpi-grid-3" id="reportSummary"></div>' +

        '<div class="ff-grid-2">' +
          '<article class="ff-card">' +
            '<div class="ff-card-head">' +
              '<div>' +
                '<h3 class="ff-card-title">Tren Arus Kas (6 Bulan Terakhir)</h3>' +
                '<p class="ff-card-sub">Nilai 0 tetap di-plot sebagai 0</p>' +
              '</div>' +
            '</div>' +
            '<div class="ff-chart-box" style="position:relative;height:260px;width:100%;">' +
              '<canvas id="reportTrendChart"></canvas>' +
            '</div>' +
          '</article>' +

          '<article class="ff-card">' +
            '<div class="ff-card-head">' +
              '<div>' +
                '<h3 class="ff-card-title">Porsi Pengeluaran</h3>' +
                '<p class="ff-card-sub">Mengecualikan Transfer &amp; Penyesuaian Saldo</p>' +
              '</div>' +
            '</div>' +
            '<div id="reportDonutWrap">' +
              '<div class="ff-chart-box ff-donut-box" style="position:relative;height:200px;width:100%;">' +
                '<canvas id="reportExpenseDonutChart"></canvas>' +
              '</div>' +
              '<div id="reportCategoryList"></div>' +
            '</div>' +
          '</article>' +
        '</div>' +

        '<article class="ff-card">' +
          '<div class="ff-card-head">' +
            '<h3 class="ff-card-title" id="reportTableTitle">Rincian Transaksi Bulanan</h3>' +
          '</div>' +
          '<div id="reportTxTableMount"></div>' +
          '<div id="reportPagination"></div>' +
        '</article>' +
      '</div>'
    );

    var shell = container.querySelector('#reportShell');
    bindReportEvents(shell, container);
    return shell;
  }

  function syncReportControls(shell) {
    var ym = FF.state.laporanMonth;
    var selectEl = shell.querySelector('#reportMonthSelect');
    if (selectEl) {
      var months = buildMonthOptions([ym]);
      var html = '';
      for (var i = 0; i < months.length; i++) {
        var m = months[i];
        html += '<option value="' + esc(m) + '"' + (m === ym ? ' selected' : '') + '>' + esc(fmtMonthLabel(m, false)) + '</option>';
      }
      selectEl.innerHTML = html;
      selectEl.value = ym;
    }

    var periodSub = shell.querySelector('#reportPeriodSub');
    if (periodSub) {
      periodSub.textContent = 'Periode laporan: ' + fmtMonthLabel(ym, false) + ' · WITA (Asia/Makassar)';
    }

    var tableTitle = shell.querySelector('#reportTableTitle');
    if (tableTitle) {
      tableTitle.textContent = 'Rincian Transaksi ' + fmtMonthLabel(ym, false);
    }
  }

  function renderReportSummaryPlaceholder(shell, text) {
    var sumEl = shell.querySelector('#reportSummary');
    if (!sumEl) return;
    var lbl = text || '-';
    sumEl.innerHTML = (
      '<article class="ff-kpi-card">' +
        '<div class="ff-kpi-label">Pemasukan</div>' +
        '<div class="ff-kpi-val">' + esc(lbl) + '</div>' +
        '<div class="ff-kpi-sub">Total pemasukan periode ini</div>' +
      '</article>' +
      '<article class="ff-kpi-card">' +
        '<div class="ff-kpi-label">Pengeluaran</div>' +
        '<div class="ff-kpi-val">' + esc(lbl) + '</div>' +
        '<div class="ff-kpi-sub">Total pengeluaran periode ini</div>' +
      '</article>' +
      '<article class="ff-kpi-card">' +
        '<div class="ff-kpi-label">Surplus / Defisit</div>' +
        '<div class="ff-kpi-val">' + esc(lbl) + '</div>' +
        '<div class="ff-kpi-sub">&nbsp;</div>' +
      '</article>'
    );
  }

  function renderReportSummary(shell, income, expense, surplus, savedPct) {
    var sumEl = shell.querySelector('#reportSummary');
    if (!sumEl) return;
    var isSurplus = surplus >= 0;
    sumEl.innerHTML = (
      '<article class="ff-kpi-card">' +
        '<div class="ff-kpi-label">Pemasukan</div>' +
        '<div class="ff-kpi-val ff-amt-income">' + esc(fmtRp(income)) + '</div>' +
        '<div class="ff-kpi-sub">Total pemasukan periode ini</div>' +
      '</article>' +
      '<article class="ff-kpi-card">' +
        '<div class="ff-kpi-label">Pengeluaran</div>' +
        '<div class="ff-kpi-val ff-amt-expense">' + esc(fmtRp(expense)) + '</div>' +
        '<div class="ff-kpi-sub">Total pengeluaran periode ini</div>' +
      '</article>' +
      '<article class="ff-kpi-card">' +
        '<div class="ff-kpi-label">' + (isSurplus ? 'Surplus' : 'Defisit') + '</div>' +
        '<div class="ff-kpi-val ' + (isSurplus ? 'ff-amt-income' : 'ff-amt-expense') + '">' + esc(fmtRp(surplus)) + '</div>' +
        '<div class="ff-kpi-sub">' +
          '<span class="ff-badge ' + (isSurplus ? 'ff-badge-saved' : 'ff-badge-deficit') + '">' +
            esc(fmtPct(savedPct, { decimals: 1, showPlus: false })) + ' Disimpan' +
          '</span>' +
        '</div>' +
      '</article>'
    );
  }

  function renderReportTrendChart(canvasId, trenList) {
    destroyChart('reportTrendChart');
    var canvas = document.getElementById(canvasId);
    if (!canvas) return;
    if (typeof window.Chart === 'undefined') {
      setChartUnavailable(canvas, 'Grafik tren membutuhkan Chart.js (periksa koneksi CDN).');
      return;
    }
    clearChartUnavailable(canvas);

    var palette = getChartThemePalette();
    var list = Array.isArray(trenList) ? trenList : [];
    var labels = list.map(function (item) {
      if (item && /^\d{4}-\d{2}$/.test(String(item.bulan || ''))) {
        return fmtMonthLabel(item.bulan, true);
      }
      return normalizeMonthText((item && (item.label || item.bulan)) || '-');
    });
    // Pastikan nilai 0 tetap di-plot sebagai 0 (bukan null).
    var incomeData = list.map(function (item) { return toZeroNum(item && item.income); });
    var expenseData = list.map(function (item) { return toZeroNum(item && item.expense); });
    var netData = list.map(function (item) { return toZeroNum(item && item.net); });

    var ctx = canvas.getContext('2d');
    FF.charts.reportTrendChart = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Pemasukan',
            data: incomeData,
            borderColor: '#10b981',
            backgroundColor: hexToRgba('#10b981', 0.16),
            borderWidth: 2.2,
            tension: 0.32,
            fill: true,
            pointRadius: 3.5,
            pointHoverRadius: 5.5
          },
          {
            label: 'Pengeluaran',
            data: expenseData,
            borderColor: '#f43f5e',
            backgroundColor: hexToRgba('#f43f5e', 0.14),
            borderWidth: 2.2,
            tension: 0.32,
            fill: true,
            pointRadius: 3.5,
            pointHoverRadius: 5.5
          },
          {
            label: 'Net',
            data: netData,
            borderColor: palette.dark ? '#818cf8' : '#4f46e5',
            backgroundColor: hexToRgba('#6366f1', 0.08),
            borderWidth: 2,
            borderDash: [5, 4],
            tension: 0.32,
            fill: false,
            pointRadius: 3,
            pointHoverRadius: 5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              boxWidth: 12,
              usePointStyle: true,
              color: palette.text
            }
          },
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
            ticks: { color: palette.text }
          },
          y: {
            suggestedMin: 0,
            grid: {
              color: function (ctxGrid) {
                return ctxGrid.tick && ctxGrid.tick.value === 0 ? palette.zeroGrid : palette.grid;
              }
            },
            ticks: {
              color: palette.text,
              callback: function (value) {
                return fmtShortRp(value);
              }
            }
          }
        }
      }
    });
  }

  function renderReportExpenseDonut(shell, categories, errorMsg) {
    destroyChart('reportExpenseDonut');
    var wrap = shell.querySelector('#reportDonutWrap');
    var canvas = shell.querySelector('#reportExpenseDonutChart');
    var listEl = shell.querySelector('#reportCategoryList');
    if (!wrap || !listEl) return;

    if (errorMsg) {
      if (canvas && canvas.parentElement) canvas.parentElement.style.display = 'none';
      listEl.innerHTML = (
        '<div class="ff-error-state">' +
          '<p>' + esc(errorMsg) + '</p>' +
          '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="report-retry">Coba lagi</button>' +
        '</div>'
      );
      return;
    }

    if (!categories || categories.length === 0) {
      if (canvas && canvas.parentElement) canvas.parentElement.style.display = 'none';
      listEl.innerHTML = '<div class="ff-empty-state"><p>Tidak ada pengeluaran pada bulan ini.</p></div>';
      return;
    }

    if (canvas && canvas.parentElement) canvas.parentElement.style.display = '';
    if (canvas) {
      if (typeof window.Chart === 'undefined') {
        setChartUnavailable(canvas, 'Grafik donut membutuhkan Chart.js.');
      } else {
        clearChartUnavailable(canvas);
        var palette = getChartThemePalette();
        var ctx = canvas.getContext('2d');
        FF.charts.reportExpenseDonut = new window.Chart(ctx, {
          type: 'doughnut',
          data: {
            labels: categories.map(function (c) { return c.nama_kategori; }),
            datasets: [{
              data: categories.map(function (c) { return c.nominal; }),
              backgroundColor: categories.map(function (c) { return c.warna_hex; }),
              borderWidth: 2,
              borderColor: palette.donutBorder,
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
                    var item = categories[context.dataIndex];
                    var pct = item ? fmtPct(item.persen_pct, { decimals: 1, showPlus: false }) : '';
                    return context.label + ': ' + fmtRp(context.parsed) + (pct ? ' (' + pct + ')' : '');
                  }
                }
              }
            }
          }
        });
      }
    }

    var html = '<div class="ff-cat-breakdown-list">';
    for (var i = 0; i < categories.length; i++) {
      var c = categories[i];
      var barW = Math.max(0, Math.min(100, toZeroNum(c.persen_pct)));
      html += (
        '<div class="ff-cat-row">' +
          '<div class="ff-cat-row-head">' +
            '<span class="ff-cat-dot ff-cat-dot-sm" style="background:' + esc(c.warna_hex) + '">' + esc(c.ikon_huruf) + '</span>' +
            '<span class="ff-cat-row-name">' + esc(c.nama_kategori) + '</span>' +
            '<span class="ff-cat-row-pct">' + esc(fmtPct(c.persen_pct, { decimals: 1, showPlus: false })) + '</span>' +
            '<strong class="ff-cat-row-val">' + esc(fmtRp(c.nominal)) + '</strong>' +
          '</div>' +
          '<div class="ff-progress-track ff-progress-thin">' +
            '<div class="ff-progress-fill" style="width:' + barW.toFixed(1) + '%;background:' + esc(c.warna_hex) + '"></div>' +
          '</div>' +
        '</div>'
      );
    }
    html += '</div>';
    listEl.innerHTML = html;
  }

  function findTrendForMonth(ym) {
    var list = Array.isArray(FF.state.tren_6_bulan) ? FF.state.tren_6_bulan : [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && String(list[i].bulan || '') === ym) {
        return list[i];
      }
    }
    return null;
  }

  async function resolveReportCategories(ym, forceRefresh) {
    var activeYm = getActiveMonth();
    if (ym === activeYm) {
      var txCur = Array.isArray(FF.state.log_transaksi_bulan_ini) ? FF.state.log_transaksi_bulan_ini : [];
      return {
        categories: normalizeExpenseCategories(FF.state.pengeluaran_kategori, txCur),
        error: ''
      };
    }
    if (!forceRefresh && reportCategoryCache[ym]) {
      return { categories: reportCategoryCache[ym], error: '' };
    }
    try {
      var expAll = await fetchAllTransactions({
        bulan: ym,
        tipe: 'EXPENSE',
        q: ''
      });
      var built = aggregateCategoriesFromTransactions(expAll.items);
      if (!expAll.truncated) {
        reportCategoryCache[ym] = built;
      }
      return {
        categories: built,
        error: expAll.failed_page
          ? 'Sebagian halaman kategori gagal dimuat (halaman ' + expAll.failed_page + ').'
          : ''
      };
    } catch (err) {
      return {
        categories: [],
        error: (err && err.message) ? err.message : 'Gagal memuat distribusi kategori pengeluaran.'
      };
    }
  }

  async function loadAndRenderReport(container, options) {
    ensureStateDefaults();
    var opts = options || {};
    var forceRefresh = !!opts.forceRefresh;
    if (forceRefresh) {
      reportCategoryCache = {};
    }

    var shell = ensureReportShell(container);
    syncReportControls(shell);

    var ym = FF.state.laporanMonth;
    var activeYm = getActiveMonth();
    var kpi = (FF.state.dashboard_kpi && typeof FF.state.dashboard_kpi === 'object')
      ? FF.state.dashboard_kpi
      : {};
    var tableEl = shell.querySelector('#reportTxTableMount');
    var pageEl = shell.querySelector('#reportPagination');
    var seq = ++reportReqSeq;

    renderReportTrendChart('reportTrendChart', FF.state.tren_6_bulan);
    if (tableEl) {
      tableEl.innerHTML = '<div class="ff-loading-state">Memuat rincian transaksi ' + esc(fmtMonthLabel(ym, true)) + '...</div>';
    }
    if (pageEl) pageEl.innerHTML = '';

    // Tampilkan angka awal sementara (atau placeholder netral bila bulan tidak ada di tren)
    if (ym === activeYm) {
      var initInc = toZeroNum(kpi.pemasukan_bulan_ini);
      var initExp = toZeroNum(kpi.pengeluaran_bulan_ini);
      var initSur = (kpi.surplus_bulan_ini !== undefined && kpi.surplus_bulan_ini !== null && kpi.surplus_bulan_ini !== '')
        ? toZeroNum(kpi.surplus_bulan_ini)
        : (initInc - initExp);
      var initPct = (kpi.rasio_tabungan_pct !== undefined && kpi.rasio_tabungan_pct !== null && kpi.rasio_tabungan_pct !== '')
        ? toZeroNum(kpi.rasio_tabungan_pct)
        : (initInc > 0 ? (initSur / initInc) * 100 : 0);
      renderReportSummary(shell, initInc, initExp, initSur, initPct);
    } else {
      var trenFallback = findTrendForMonth(ym);
      if (trenFallback) {
        var tInc = toZeroNum(trenFallback.income);
        var tExp = toZeroNum(trenFallback.expense);
        var tSur = toZeroNum(trenFallback.net);
        var tPct = tInc > 0 ? (tSur / tInc) * 100 : 0;
        renderReportSummary(shell, tInc, tExp, tSur, tPct);
      } else {
        renderReportSummaryPlaceholder(shell, '...');
      }
    }

    try {
      if (typeof FF.loadTransactions !== 'function') {
        throw new Error('Fungsi FF.loadTransactions tidak ditemukan.');
      }
      var listPromise = FF.loadTransactions({
        bulan: ym,
        tipe: 'ALL',
        q: '',
        page: Math.max(1, toNum(FF.state.laporanPage, 1)),
        page_size: PAGE_SIZE
      });
      var catPromise = opts.skipCategories && reportCategoryCache[ym]
        ? Promise.resolve({ categories: reportCategoryCache[ym], error: '' })
        : resolveReportCategories(ym, forceRefresh);

      var results = await Promise.all([listPromise, catPromise]);
      if (seq !== reportReqSeq) return;

      var res = results[0];
      var catResult = results[1] || { categories: [], error: '' };
      if (!res || res.status !== 'ok') {
        throw new Error((res && res.message) || 'Gagal memuat laporan bulanan.');
      }

      var normalized = normalizeTxListPayload(res, FF.state.laporanPage, PAGE_SIZE);
      FF.state.laporanData = normalized;
      FF.state.laporanPage = normalized.page;

      var inc;
      var exp;
      var sur;
      var savePct;
      if (ym === activeYm) {
        inc = toZeroNum(kpi.pemasukan_bulan_ini);
        exp = toZeroNum(kpi.pengeluaran_bulan_ini);
        sur = (kpi.surplus_bulan_ini !== undefined && kpi.surplus_bulan_ini !== null && kpi.surplus_bulan_ini !== '')
          ? toZeroNum(kpi.surplus_bulan_ini)
          : (inc - exp);
        savePct = (kpi.rasio_tabungan_pct !== undefined && kpi.rasio_tabungan_pct !== null && kpi.rasio_tabungan_pct !== '')
          ? toZeroNum(kpi.rasio_tabungan_pct)
          : (inc > 0 ? (sur / inc) * 100 : 0);
      } else {
        inc = normalized.sum_income;
        exp = normalized.sum_expense;
        sur = inc - exp;
        savePct = inc > 0 ? (sur / inc) * 100 : 0;
      }

      renderReportSummary(shell, inc, exp, sur, savePct);
      renderReportExpenseDonut(shell, catResult.categories, catResult.error);

      if (tableEl) {
        tableEl.innerHTML = renderTxTableAndCards(normalized.items, {
          emptyText: 'Belum ada transaksi pada bulan ' + fmtMonthLabel(ym, false) + '.',
          showResetBtn: false
        });
      }
      if (pageEl) {
        pageEl.innerHTML = renderPaginationHtml(
          normalized.page,
          Math.max(1, normalized.total_pages),
          normalized.total_rows,
          'report-page'
        );
      }
    } catch (err) {
      if (seq !== reportReqSeq) return;
      if (ym !== activeYm) {
        renderReportSummaryPlaceholder(shell, '-');
      }
      if (tableEl) {
        tableEl.innerHTML = (
          '<div class="ff-error-state">' +
            '<p>' + esc(err && err.message ? err.message : 'Gagal memuat laporan.') + '</p>' +
            '<button type="button" class="ff-btn ff-btn-sm ff-btn-outline" data-action="report-retry">Coba lagi</button>' +
          '</div>'
        );
      }
      if (pageEl) pageEl.innerHTML = '';
    }
  }

  async function exportReportCsv() {
    ensureStateDefaults();
    var ym = FF.state.laporanMonth;
    var btn = document.getElementById('reportExportCsvBtn');
    var originalText = btn ? btn.textContent : 'Export CSV';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Mengekspor...';
    }

    try {
      var allData = await fetchAllTransactions({
        bulan: ym,
        tipe: 'ALL',
        q: ''
      });
      if (allData.items.length === 0) {
        notify('Tidak ada transaksi pada ' + fmtMonthLabel(ym, false) + ' untuk diekspor.', 'warning');
        return;
      }
      var headers = [
        'ID_Transaksi', 'Tanggal', 'Tipe', 'Kategori', 'Akun', 'ID_Akun',
        'Catatan', 'Nominal', 'Transfer_Group_ID', 'ID_Batch', 'No_Ref',
        'Status', 'Updated_At'
      ];
      var rows = allData.items.map(function (tx) {
        return [
          tx.ID_Transaksi || '',
          tx.Tanggal || '',
          tx.Tipe || '',
          tx.Kategori || '',
          getAccountName(tx.ID_Akun),
          tx.ID_Akun || '',
          tx.Catatan || '',
          toZeroNum(tx.Nominal),
          tx.Transfer_Group_ID || '',
          tx.ID_Batch || '',
          tx.No_Ref || '',
          tx.Status || '',
          tx.Updated_At || ''
        ];
      });
      downloadCsv('launa-finance-pro-laporan-' + safeFilenamePart(ym) + '.csv', headers, rows);
      if (allData.truncated) {
        notify(
          'Laporan diekspor ' + rows.length + ' baris (sebagian terpotong' +
            (allData.failed_page ? ' di halaman ' + allData.failed_page : ' karena batas halaman') + ').',
          'warning'
        );
      } else {
        notify('Berhasil mengekspor laporan ' + fmtMonthLabel(ym, false) + ' (' + rows.length + ' baris).', 'success');
      }
    } catch (err) {
      notify(err && err.message ? err.message : 'Gagal mengekspor laporan CSV.', 'error');
    } finally {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }
  }

  function bindReportEvents(shell, container) {
    if (!shell || shell.dataset.reportBound === '1') return;
    shell.dataset.reportBound = '1';

    var monthEl = shell.querySelector('#reportMonthSelect');
    if (monthEl) {
      monthEl.addEventListener('change', function () {
        FF.state.laporanMonth = monthEl.value || getActiveMonth();
        FF.state.laporanPage = 1;
        loadAndRenderReport(container, { skipCategories: false });
      });
    }

    shell.addEventListener('click', function (ev) {
      var target = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
      if (!target || !shell.contains(target) || target.disabled) return;
      var action = target.getAttribute('data-action');

      if (action === 'report-page') {
        var nextPage = parseInt(target.getAttribute('data-page'), 10);
        if (!Number.isFinite(nextPage) || nextPage < 1) return;
        FF.state.laporanPage = nextPage;
        loadAndRenderReport(container, { skipCategories: true });
      } else if (action === 'report-export-csv') {
        exportReportCsv();
      } else if (action === 'report-print') {
        window.print();
      } else if (action === 'report-retry') {
        loadAndRenderReport(container, { forceRefresh: true });
      }
    });
  }

  async function renderReport(containerArg, options) {
    ensureStateDefaults();
    var container = getContainer(containerArg, 'view-report');
    if (!container) return;
    await loadAndRenderReport(container, options || {});
  }

  /* =========================================================================
   * 5. EKSPOR PUBLIK KE NAMESPACE window.FF
   * ========================================================================= */

  FF.renderDashboard = renderDashboard;
  FF.renderHistory = renderHistory;
  FF.renderReport = renderReport;
  FF.exportHistoryCsv = exportHistoryCsv;
  FF.exportReportCsv = exportReportCsv;
  FF.destroyChart = destroyChart;
  FF.destroyAllCharts = destroyAllCharts;
  FF.refreshReportCache = function (opts) {
    reportCategoryCache = {};
    if (opts && opts.resetMonth) {
      var ym = getActiveMonth();
      FF.state.laporanMonth = ym;
      FF.state.laporanPage = 1;
      if (FF.state.riwayatFilter && typeof FF.state.riwayatFilter === 'object') {
        FF.state.riwayatFilter.bulan = ym;
        FF.state.riwayatFilter.page = 1;
      }
    }
  };
})(window);
// === END OF js/charts-dashboard.js ===