/**
 * Launa Finance Pro V2.0
 * File   : js/core.js — Core, Helpers, Demo Seed, State & API Client
 * Shared : window.FF
 * Zona   : Asia/Makassar (WITA / UTC+8)
 * Catatan: Namespace internal window.FF dipertahankan untuk kompatibilitas lintas modul.
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});

  /* =========================================================================
   * 1. KONSTANTA & STORAGE HELPERS (MIGRASI OTOMATIS ffpro_* -> launa_ff_*)
   * ========================================================================= */
  FF.BRAND = 'Launa Finance Pro';
  FF.BRAND_FULL = 'Launa Finance Pro V2.0';
  FF.VERSION = 'V2.0';
  FF.TIMEZONE = 'Asia/Makassar';
  FF.REQUEST_TIMEOUT_MS = 25000;
  FF.DEMO_MONTH = '2026-08';
  FF.DEMO_REF_DATE = '2026-08-31';

  FF.STORAGE_KEYS = Object.freeze({
    API_URL: 'launa_ff_api_url',
    API_TOKEN: 'launa_ff_api_token',
    THEME_MODE: 'launa_ff_theme_mode',
    HIDE_BALANCES: 'launa_ff_hide_balances',
    PENDING_DRAFTS: 'launa_ff_pending_drafts',
    FILTER_STATE: 'launa_ff_filter_state',
    INVEST_UI: 'launa_ff_invest_ui'
  });

  // Pemetaan migrasi baca-fallback dari key lama (ffpro_*) agar kredensial user tetap aman
  const LEGACY_STORAGE_KEYS = Object.freeze({
    launa_ff_api_url: 'ffpro_api_url',
    launa_ff_api_token: 'ffpro_api_token',
    launa_ff_theme_mode: 'ffpro_theme_mode',
    launa_ff_hide_balances: 'ffpro_hide_balances',
    launa_ff_pending_drafts: 'ffpro_pending_drafts',
    launa_ff_filter_state: 'ffpro_filter_state'
  });

  const MONTH_NAMES_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  const MONTH_SHORT_ID = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'
  ];
  const WEEKDAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  const SENSITIVE_KEY_RE = /^(token|token_?api|api_?token|auth_?token|access_?token|refresh_?token|api_?key|x-?api-?key|api_?url|url_?api|secret|client_?secret|password|passwd|authorization)$/i;

  FF.storageGet = function (key, fallback) {
    try {
      let val = global.localStorage.getItem(key);
      if (val === null && LEGACY_STORAGE_KEYS[key]) {
        const legacyVal = global.localStorage.getItem(LEGACY_STORAGE_KEYS[key]);
        if (legacyVal !== null) {
          val = legacyVal;
          global.localStorage.setItem(key, legacyVal);
        }
      }
      return val === null ? (fallback === undefined ? null : fallback) : val;
    } catch (_err) {
      return fallback === undefined ? null : fallback;
    }
  };

  FF.storageSet = function (key, value) {
    try {
      global.localStorage.setItem(key, String(value));
      return true;
    } catch (_err) {
      return false;
    }
  };

  FF.storageRemove = function (key) {
    try {
      global.localStorage.removeItem(key);
      return true;
    } catch (_err) {
      return false;
    }
  };

  FF.storageGetJSON = function (key, fallback) {
    try {
      const raw = FF.storageGet(key, null);
      if (!raw) return fallback === undefined ? null : fallback;
      return JSON.parse(raw);
    } catch (_err) {
      return fallback === undefined ? null : fallback;
    }
  };

  FF.storageSetJSON = function (key, obj) {
    try {
      global.localStorage.setItem(key, JSON.stringify(obj));
      return true;
    } catch (_err) {
      return false;
    }
  };

  /* =========================================================================
   * 2. HELPER MURNI (SANITASI, UANG, PERSEN, WITA, KEAMANAN, BADGE TAGIHAN)
   * ========================================================================= */
  FF.escapeHtml = function (val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  function parseLocalizedNumber(val) {
    if (typeof val === 'number') {
      if (!Number.isFinite(val) || val === 0) return 0;
      return val;
    }
    const raw = String(val === null || val === undefined ? '' : val).trim();
    if (!raw) return NaN;

    // Bersihkan awalan/akhiran mata uang dan spasi agar "-Rp 150.000" / "Rp -150.000" aman
    const withoutCurrency = raw.replace(/\b(?:rp|idr)\b\.?/gi, '').replace(/\s+/g, '');
    if (!withoutCurrency) return NaN;

    const isNeg = /^\-/.test(withoutCurrency);
    const unsigned = withoutCurrency.replace(/[^\d.,]/g, '');
    if (!unsigned || !/\d/.test(unsigned)) return NaN;

    const hasDot = unsigned.indexOf('.') >= 0;
    const hasComma = unsigned.indexOf(',') >= 0;
    let normalized = unsigned;

    if (hasDot && hasComma) {
      if (unsigned.lastIndexOf(',') > unsigned.lastIndexOf('.')) {
        // Format Indonesia: "1.000.000,50"
        normalized = unsigned.replace(/\./g, '').replace(',', '.');
      } else {
        // Format Internasional: "1,000,000.50"
        normalized = unsigned.replace(/,/g, '');
      }
    } else if (hasDot) {
      if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(unsigned)) {
        // Ribuan bertitik Indonesia: "1.500", "150.000", "1.000.000" (hindari "0.125")
        normalized = unsigned.replace(/\./g, '');
      } else if ((unsigned.match(/\./g) || []).length > 1) {
        const parts = unsigned.split('.');
        const last = parts.pop();
        normalized = parts.join('') + '.' + last;
      }
    } else if (hasComma) {
      if (/^[1-9]\d{0,2}(,\d{3})+$/.test(unsigned)) {
        // Ribuan berkoma: "1,000,000", "150,000"
        normalized = unsigned.replace(/,/g, '');
      } else if ((unsigned.match(/,/g) || []).length > 1) {
        const parts = unsigned.split(',');
        const last = parts.pop();
        normalized = parts.join('') + '.' + last;
      } else {
        // Desimal berkoma Indonesia: "150000,50", "0,5", "12,5"
        normalized = unsigned.replace(',', '.');
      }
    }

    const num = Number(normalized);
    if (!Number.isFinite(num)) return NaN;
    if (num === 0) return 0;
    return isNeg ? -num : num;
  }

  FF.safeNum = function (val, fallback) {
    const fb = fallback === undefined ? 0 : fallback;
    const n = parseLocalizedNumber(val);
    return Number.isFinite(n) ? n : fb;
  };

  FF.parseMoneyInput = function (val) {
    const n = parseLocalizedNumber(val);
    if (!Number.isFinite(n) || n === 0) return 0;
    return n;
  };

  FF.fmtRp = function (val, opts) {
    const options = opts || {};
    const isMasked = options.masked !== undefined
      ? Boolean(options.masked)
      : Boolean(FF.state && FF.state.hideBalances && !options.forceShow);
    if (isMasked) return 'Rp ••••••';
    const num = Math.round(FF.safeNum(val, 0));
    const absStr = Math.abs(num).toLocaleString('id-ID');
    if (num < 0) return '-Rp ' + absStr;
    if (options.showPlus && num > 0) return '+Rp ' + absStr;
    return 'Rp ' + absStr;
  };

  /**
   * fmtPct: angka input SUDAH berskala 0-100 (mis. 30.8 => "30.8%", 23 => "23.0%").
   * Pemisah desimal seragam aplikasi: TITIK (".") — selaraskan deltaSavePoin di charts-dashboard.js.
   * DILARANG mengalikan 100 lagi.
   */
  FF.fmtPct = function (val, opts) {
    const options = opts || {};
    const digits = options.decimals === undefined ? 1 : Math.max(0, Number(options.decimals) || 0);
    const n = FF.safeNum(val, NaN);
    if (!Number.isFinite(n)) return (0).toFixed(digits) + '%';
    const threshold = Math.pow(10, -digits) / 2;
    const cleanNum = Math.abs(n) < threshold ? 0 : n;
    const sign = options.showPlus && cleanNum > 0 ? '+' : '';
    return sign + cleanNum.toFixed(digits) + '%';
  };

  function getWitaParts(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: FF.TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const map = {};
    formatter.formatToParts(d).forEach(function (part) {
      map[part.type] = part.value;
    });
    const yearNum = parseInt(map.year, 10);
    const monthNum = parseInt(map.month, 10);
    const dayNum = parseInt(map.day, 10);
    const hhNum = Number(map.hour === '24' ? '0' : map.hour);
    const hh = String(hhNum).padStart(2, '0');
    const dayOfWeek = new Date(Date.UTC(yearNum, monthNum - 1, dayNum)).getUTCDay();
    return {
      year: map.year,
      month: map.month,
      day: map.day,
      hour: hh,
      hourNum: hhNum,
      minute: map.minute,
      second: map.second,
      weekdayId: WEEKDAY_SHORT_ID[dayOfWeek] || ''
    };
  }

  FF.todayWita = function (dateObj) {
    const p = getWitaParts(dateObj);
    return p.year + '-' + p.month + '-' + p.day;
  };

  FF.nowTimestampWita = function (dateObj) {
    const p = getWitaParts(dateObj);
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
  };

  FF.clockDisplayWita = function (dateObj) {
    const p = getWitaParts(dateObj);
    const mIdx = Math.max(0, Math.min(11, parseInt(p.month, 10) - 1));
    const h12 = p.hourNum % 12 || 12;
    const ampm = p.hourNum >= 12 ? 'PM' : 'AM';
    return {
      dateLabel: p.weekdayId + ', ' + parseInt(p.day, 10) + ' ' + MONTH_SHORT_ID[mIdx] + ' ' + p.year,
      timeLabel: String(h12).padStart(2, '0') + ':' + p.minute + ' ' + ampm
    };
  };

  FF.greetingWita = function (namaSapaan) {
    const h = getWitaParts().hourNum;
    const rawName = String(namaSapaan || 'Boss!').trim() || 'Boss!';
    const suffix = /[!?.]$/.test(rawName) ? rawName : rawName + '!';
    if (h >= 4 && h < 11) return 'Selamat Pagi, ' + suffix;
    if (h >= 11 && h < 15) return 'Selamat Siang, ' + suffix;
    if (h >= 15 && h < 18) return 'Selamat Sore, ' + suffix;
    return 'Selamat Malam, ' + suffix;
  };

  FF.formatMonthLabel = function (ym, shortForm) {
    if (!ym || !/^\d{4}-\d{2}$/.test(String(ym))) return String(ym || '-');
    const parts = String(ym).split('-');
    const y = parts[0];
    const mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
    return shortForm
      ? MONTH_SHORT_ID[mIdx] + " '" + y.slice(2)
      : MONTH_NAMES_ID[mIdx] + ' ' + y;
  };

  FF.shiftMonth = function (ym, deltaMonths) {
    const base = /^\d{4}-\d{2}$/.test(String(ym || '')) ? String(ym) : FF.DEMO_MONTH;
    const parts = base.split('-');
    const total = parseInt(parts[0], 10) * 12 + (parseInt(parts[1], 10) - 1) + FF.safeNum(deltaMonths, 0);
    const y = Math.floor(total / 12);
    const m = ((total % 12) + 12) % 12;
    return y + '-' + String(m + 1).padStart(2, '0');
  };

  FF.daysBetweenDates = function (fromYmd, toYmd) {
    const a = String(fromYmd || '').slice(0, 10).split('-');
    const b = String(toYmd || '').slice(0, 10).split('-');
    if (a.length !== 3 || b.length !== 3) return 0;
    const utcA = Date.UTC(parseInt(a[0], 10), parseInt(a[1], 10) - 1, parseInt(a[2], 10));
    const utcB = Date.UTC(parseInt(b[0], 10), parseInt(b[1], 10) - 1, parseInt(b[2], 10));
    if (!Number.isFinite(utcA) || !Number.isFinite(utcB)) return 0;
    return Math.round((utcB - utcA) / 86400000);
  };

  FF.formatDateShort = function (ymd) {
    const s = String(ymd || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '-';
    const p = s.split('-');
    const mIdx = Math.max(0, Math.min(11, parseInt(p[1], 10) - 1));
    return parseInt(p[2], 10) + ' ' + MONTH_SHORT_ID[mIdx] + ' ' + p[0];
  };

  FF.formatDateDayMonth = function (ymd) {
    const s = String(ymd || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '-';
    const p = s.split('-');
    const mIdx = Math.max(0, Math.min(11, parseInt(p[1], 10) - 1));
    return parseInt(p[2], 10) + ' ' + MONTH_SHORT_ID[mIdx];
  };

  FF.genBatchId = function (prefix) {
    const pfx = prefix || 'BATCH';
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return pfx + '-' + global.crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
    }
    const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
    return pfx + '-' + Date.now().toString(36).toUpperCase() + '-' + rand;
  };

  FF.isActiveRecord = function (row) {
    if (!row || typeof row !== 'object') return false;
    const rawStatus = row.Status === undefined || row.Status === null || row.Status === ''
      ? 'ACTIVE'
      : row.Status;
    return String(rawStatus).trim().toUpperCase() === 'ACTIVE';
  };

  /**
   * isExcludedFromCashflow: menerima string nama kategori ("Transfer", "Penyesuaian Saldo")
   * ATAU objek transaksi ({ Kategori, Tipe }). Case-insensitive.
   */
  FF.isExcludedFromCashflow = function (kategoriOrTx) {
    if (!kategoriOrTx) return false;
    if (typeof kategoriOrTx === 'string') {
      const kat = kategoriOrTx.trim().toLowerCase();
      return kat === 'transfer' || kat === 'penyesuaian saldo';
    }
    if (typeof kategoriOrTx === 'object') {
      const kat = String(
        kategoriOrTx.Kategori || kategoriOrTx.Nama_Kategori || kategoriOrTx.kategori || ''
      ).trim().toLowerCase();
      const tipe = String(
        kategoriOrTx.Tipe || kategoriOrTx.Jenis || kategoriOrTx.tipe || ''
      ).trim().toUpperCase();
      return kat === 'transfer' || kat === 'penyesuaian saldo' || tipe === 'TRANSFER' || tipe === 'ADJUSTMENT';
    }
    return false;
  };

  FF.formatDueBadge = function (bill) {
    const statusBayar = String((bill && bill.Status_Bayar) || '').trim().toLowerCase();
    if (!bill || statusBayar === 'paid') {
      return { show: false, text: '', tone: '', cls: 'hidden', sisaHari: null };
    }
    const rawSisa = bill.Sisa_Hari;
    const sisa = rawSisa !== undefined && rawSisa !== null && rawSisa !== '' && Number.isFinite(Number(rawSisa))
      ? Math.round(Number(rawSisa))
      : FF.daysBetweenDates(
          (FF.state && FF.state.mode === 'demo' && FF.state.bulanAktif === FF.DEMO_MONTH)
            ? FF.DEMO_REF_DATE
            : FF.todayWita(),
          bill.Tgl_Jatuh_Tempo
        );

    if (sisa < 0) {
      return {
        show: true,
        text: 'Telat ' + Math.abs(sisa) + ' hari',
        tone: 'danger',
        cls: 'badge-due badge-danger',
        sisaHari: sisa
      };
    }
    if (sisa === 0) {
      return {
        show: true,
        text: 'Hari ini',
        tone: 'warning',
        cls: 'badge-due badge-warning',
        sisaHari: 0
      };
    }
    return {
      show: true,
      text: sisa + ' hari lagi',
      tone: sisa <= 5 ? 'warning' : 'neutral',
      cls: sisa <= 5 ? 'badge-due badge-warning' : 'badge-due badge-neutral',
      sisaHari: sisa
    };
  };

  FF.debounce = function (fn, delay) {
    let timer = null;
    return function () {
      const ctx = this;
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, delay);
    };
  };

  FF.csvEscape = function (val) {
    if (typeof val === 'number') {
      return Number.isFinite(val) ? String(val) : '';
    }
    let s = String(val === null || val === undefined ? '' : val);
    const trimmed = s.trim();
    const isPureNegNumber = /^\-\d+(?:[.,]\d+)*$/.test(trimmed);
    if (!isPureNegNumber && /^\s*[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };

  FF.redactSensitiveText = function (text) {
    if (text === null || text === undefined) return '';
    let s = String(text);
    const activeTok = (FF.state && FF.state.apiToken) ? String(FF.state.apiToken) : '';
    if (activeTok.length >= 4) {
      s = s.split(activeTok).join('***');
    }
    s = s.replace(
      /([?&](?:token|token_?api|api_?token|auth_?token|access_?token|refresh_?token|api_?key|secret|password|passwd)=)[^&#\s"'<>]+/gi,
      '$1***'
    );
    s = s.replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1***');
    return s;
  };

  FF.stripSensitive = function (value, _seen) {
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') return FF.redactSensitiveText(value);
    if (typeof value !== 'object') return value;

    const seen = _seen || new WeakSet();
    if (seen.has(value)) return undefined;
    seen.add(value);

    if (Array.isArray(value)) {
      const arrOut = [];
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (item && typeof item === 'object') {
          const kv = item.Key !== undefined ? item.Key : item.key;
          if (typeof kv === 'string' && SENSITIVE_KEY_RE.test(kv.trim())) continue;
        }
        arrOut.push(FF.stripSensitive(item, seen));
      }
      return arrOut;
    }

    const out = {};
    Object.keys(value).forEach(function (k) {
      if (SENSITIVE_KEY_RE.test(String(k).trim())) return;
      const v = value[k];
      if (typeof v === 'function' || v === undefined) return;
      out[k] = FF.stripSensitive(v, seen);
    });
    return out;
  };

  /* =========================================================================
   * 3. DEMO SEED LENGKAP AGUSTUS 2026 (LAUNA FINANCE PRO V2.0)
   *    - Tidak ada token asli / kredensial sensitif
   *    - Semua baris transfer tetap Tipe 'Expense' / 'Income' + Kategori 'Transfer'
   *    - Sisa_Hari tagihan_rutin dihitung dinamis dari FF.DEMO_REF_DATE
   * ========================================================================= */
  FF.DEMO_SEED = Object.freeze({
    bulan_aktif: FF.DEMO_MONTH,
    master_akun: [
      { ID_Akun: 'A01', Nama_Akun: 'BCA',                  Tipe: 'Bank',         Saldo_Awal: 18828000, Status: 'ACTIVE', Saldo_Saat_Ini: 50528000, Porsi_Pct: 105.3 },
      { ID_Akun: 'A02', Nama_Akun: 'Bank Jago',            Tipe: 'Bank',         Saldo_Awal: 2371000,  Status: 'ACTIVE', Saldo_Saat_Ini: 569000,   Porsi_Pct: 1.2 },
      { ID_Akun: 'A03', Nama_Akun: 'GoPay',                Tipe: 'E-Wallet',     Saldo_Awal: 299000,   Status: 'ACTIVE', Saldo_Saat_Ini: 454000,   Porsi_Pct: 0.9 },
      { ID_Akun: 'A04', Nama_Akun: 'Uang Tunai',           Tipe: 'Tunai',        Saldo_Awal: 500000,   Status: 'ACTIVE', Saldo_Saat_Ini: -3574000, Porsi_Pct: -7.4 },
      { ID_Akun: 'A05', Nama_Akun: 'Kartu Kredit Mandiri', Tipe: 'Kartu Kredit', Saldo_Awal: -2000000, Status: 'ACTIVE', Saldo_Saat_Ini: -2000000, Porsi_Pct: 0.0 }
    ],
    master_kategori: [
      { ID_Kategori: 'K01', Nama_Kategori: 'Uang Pribadi',           Jenis: 'Expense',    Warna_Hex: '#3B82F6', Ikon_Huruf: 'U', Status: 'ACTIVE' },
      { ID_Kategori: 'K02', Nama_Kategori: 'Kebutuhan Rumah Tangga', Jenis: 'Expense',    Warna_Hex: '#F43F5E', Ikon_Huruf: 'K', Status: 'ACTIVE' },
      { ID_Kategori: 'K03', Nama_Kategori: 'Hiburan & Gaya Hidup',   Jenis: 'Expense',    Warna_Hex: '#10B981', Ikon_Huruf: 'H', Status: 'ACTIVE' },
      { ID_Kategori: 'K04', Nama_Kategori: 'Makan & Minum',          Jenis: 'Expense',    Warna_Hex: '#F59E0B', Ikon_Huruf: 'M', Status: 'ACTIVE' },
      { ID_Kategori: 'K05', Nama_Kategori: 'Transportasi',           Jenis: 'Expense',    Warna_Hex: '#6366F1', Ikon_Huruf: 'T', Status: 'ACTIVE' },
      { ID_Kategori: 'K06', Nama_Kategori: 'Gaji',                   Jenis: 'Income',     Warna_Hex: '#10B981', Ikon_Huruf: 'G', Status: 'ACTIVE' },
      { ID_Kategori: 'K07', Nama_Kategori: 'Transfer',               Jenis: 'Transfer',   Warna_Hex: '#14B8A6', Ikon_Huruf: 'T', Status: 'ACTIVE' },
      { ID_Kategori: 'K08', Nama_Kategori: 'Penyesuaian Saldo',      Jenis: 'Adjustment', Warna_Hex: '#64748B', Ikon_Huruf: 'P', Status: 'ACTIVE' }
    ],
    goals_tabungan: [
      { ID_Goal: 'G01', Nama_Goal: 'Dana Darurat',      Nominal_Target: 50000000, Tenggat_Bulan_Tahun: '2027-12', ID_Akun_Terkait: 'A01', Status: 'ACTIVE', Nominal_Terkumpul: 15000000, Progres_Pct: 30.0 },
      { ID_Goal: 'G02', Nama_Goal: 'Liburan ke Jepang', Nominal_Target: 25000000, Tenggat_Bulan_Tahun: '2027-08', ID_Akun_Terkait: 'A02', Status: 'ACTIVE', Nominal_Terkumpul: 5000000,  Progres_Pct: 20.0 },
      { ID_Goal: 'G03', Nama_Goal: 'Beli Gadget Baru',  Nominal_Target: 12000000, Tenggat_Bulan_Tahun: '2026-10', ID_Akun_Terkait: 'A01', Status: 'ACTIVE', Nominal_Terkumpul: 12000000, Progres_Pct: 100.0 }
    ],
    log_mutasi_goal: [
      { ID_Mutasi: 'MG-001', ID_Goal: 'G01', Arah: 'ADD', Nominal: 15000000, Tanggal: '2026-08-01', Ikut_Mutasi_Akun: 'NO', ID_Transaksi_Terkait: '', Catatan: 'Saldo awal Dana Darurat',    Status: 'ACTIVE', ID_Batch: 'SEED-MG-001' },
      { ID_Mutasi: 'MG-002', ID_Goal: 'G02', Arah: 'ADD', Nominal: 5000000,  Tanggal: '2026-08-01', Ikut_Mutasi_Akun: 'NO', ID_Transaksi_Terkait: '', Catatan: 'Saldo awal Liburan Jepang',  Status: 'ACTIVE', ID_Batch: 'SEED-MG-002' },
      { ID_Mutasi: 'MG-003', ID_Goal: 'G03', Arah: 'ADD', Nominal: 12000000, Tanggal: '2026-08-01', Ikut_Mutasi_Akun: 'NO', ID_Transaksi_Terkait: '', Catatan: 'Saldo awal Beli Gadget Baru', Status: 'ACTIVE', ID_Batch: 'SEED-MG-003' }
    ],
    tagihan_rutin: [
      { ID_Tagihan: 'B01', Nama_Tagihan: 'Tagihan Kartu Kredit Mandiri', Jenis: 'CC_PayLater', Nominal: 2000000, Tgl_Jatuh_Tempo: '2026-09-10', Frekuensi: 'Monthly', Status_Bayar: 'Pending', ID_Akun_Default: 'A01', Periode_Terakhir_Bayar: '', Status: 'ACTIVE', ID_Transaksi_Terakhir: '', Sisa_Hari: FF.daysBetweenDates(FF.DEMO_REF_DATE, '2026-09-10') },
      { ID_Tagihan: 'B02', Nama_Tagihan: 'Listrik & Air',                Jenis: 'Rutin',       Nominal: 500000,  Tgl_Jatuh_Tempo: '2026-09-05', Frekuensi: 'Monthly', Status_Bayar: 'Pending', ID_Akun_Default: 'A01', Periode_Terakhir_Bayar: '', Status: 'ACTIVE', ID_Transaksi_Terakhir: '', Sisa_Hari: FF.daysBetweenDates(FF.DEMO_REF_DATE, '2026-09-05') },
      { ID_Tagihan: 'B03', Nama_Tagihan: 'Internet (Indihome)',          Jenis: 'Rutin',       Nominal: 400000,  Tgl_Jatuh_Tempo: '2026-09-05', Frekuensi: 'Monthly', Status_Bayar: 'Pending', ID_Akun_Default: 'A01', Periode_Terakhir_Bayar: '', Status: 'ACTIVE', ID_Transaksi_Terakhir: '', Sisa_Hari: FF.daysBetweenDates(FF.DEMO_REF_DATE, '2026-09-05') },
      { ID_Tagihan: 'B04', Nama_Tagihan: 'Langganan Netflix',            Jenis: 'Rutin',       Nominal: 186000,  Tgl_Jatuh_Tempo: '2026-09-05', Frekuensi: 'Monthly', Status_Bayar: 'Pending', ID_Akun_Default: 'A03', Periode_Terakhir_Bayar: '', Status: 'ACTIVE', ID_Transaksi_Terakhir: '', Sisa_Hari: FF.daysBetweenDates(FF.DEMO_REF_DATE, '2026-09-05') },
      { ID_Tagihan: 'B05', Nama_Tagihan: 'Asuransi / Sewa',              Jenis: 'Rutin',       Nominal: 1200000, Tgl_Jatuh_Tempo: '2026-09-15', Frekuensi: 'Monthly', Status_Bayar: 'Pending', ID_Akun_Default: 'A01', Periode_Terakhir_Bayar: '', Status: 'ACTIVE', ID_Transaksi_Terakhir: '', Sisa_Hari: FF.daysBetweenDates(FF.DEMO_REF_DATE, '2026-09-15') }
    ],
    portofolio_investasi: [],
    budgeting_bulanan: [
      { ID_Budget: 'BG-01', Bulan_YYYY_MM: '2026-08', Nama_Kategori: 'Uang Pribadi',           Batas_Budget: 3000000, Status: 'ACTIVE', Realisasi: 2653000, Sisa: 347000, Persen_Pakai: 88.4 },
      { ID_Budget: 'BG-02', Bulan_YYYY_MM: '2026-08', Nama_Kategori: 'Kebutuhan Rumah Tangga', Batas_Budget: 2500000, Status: 'ACTIVE', Realisasi: 2387000, Sisa: 113000, Persen_Pakai: 95.5 },
      { ID_Budget: 'BG-03', Bulan_YYYY_MM: '2026-08', Nama_Kategori: 'Hiburan & Gaya Hidup',   Batas_Budget: 2500000, Status: 'ACTIVE', Realisasi: 2236000, Sisa: 264000, Persen_Pakai: 89.4 },
      { ID_Budget: 'BG-04', Bulan_YYYY_MM: '2026-08', Nama_Kategori: 'Makan & Minum',          Batas_Budget: 2000000, Status: 'ACTIVE', Realisasi: 1851000, Sisa: 149000, Persen_Pakai: 92.6 },
      { ID_Budget: 'BG-05', Bulan_YYYY_MM: '2026-08', Nama_Kategori: 'Transportasi',           Batas_Budget: 1500000, Status: 'ACTIVE', Realisasi: 1252000, Sisa: 248000, Persen_Pakai: 83.5 }
    ],
    log_transaksi: [
      // Juni 2026 (selaras grafik tren 6 bulan)
      { ID_Transaksi: 'TX-001', Tanggal: '2026-06-25', Tipe: 'Income',  Kategori: 'Gaji',                   ID_Akun: 'A01', Catatan: 'Gaji Bulanan Juni',             Nominal: 15000000, Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-001', No_Ref: 'REF-GAJI-2606', Status: 'ACTIVE', Updated_At: '2026-06-25 09:00:00' },
      // Juli 2026 (15.000.000 / 8.642.000)
      { ID_Transaksi: 'TX-002', Tanggal: '2026-07-25', Tipe: 'Income',  Kategori: 'Gaji',                   ID_Akun: 'A01', Catatan: 'Gaji Bulanan Juli',             Nominal: 15000000, Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-002', No_Ref: 'REF-GAJI-2607', Status: 'ACTIVE', Updated_At: '2026-07-25 09:00:00' },
      { ID_Transaksi: 'TX-003', Tanggal: '2026-07-20', Tipe: 'Expense', Kategori: 'Kebutuhan Rumah Tangga', ID_Akun: 'A01', Catatan: 'Ringkasan Pengeluaran Juli',    Nominal: 8642000,  Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-003', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-07-20 18:00:00' },
      // Agustus 2026 — tepat 18 baris (termasuk pasangan transfer TX-020 & TX-021 TRF-20260831-01)
      { ID_Transaksi: 'TX-004', Tanggal: '2026-08-10', Tipe: 'Expense', Kategori: 'Transportasi',           ID_Akun: 'A01', Catatan: 'Akumulasi Transportasi Ags',    Nominal: 1252000,  Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-004', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-10 17:00:00' },
      { ID_Transaksi: 'TX-005', Tanggal: '2026-08-12', Tipe: 'Expense', Kategori: 'Hiburan & Gaya Hidup',   ID_Akun: 'A02', Catatan: 'Akumulasi Hiburan Ags',         Nominal: 1802000,  Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-005', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-12 19:30:00' },
      { ID_Transaksi: 'TX-006', Tanggal: '2026-08-14', Tipe: 'Expense', Kategori: 'Makan & Minum',          ID_Akun: 'A04', Catatan: 'Akumulasi Makan & Minum Ags',   Nominal: 1851000,  Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-006', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-14 20:00:00' },
      { ID_Transaksi: 'TX-007', Tanggal: '2026-08-16', Tipe: 'Expense', Kategori: 'Kebutuhan Rumah Tangga', ID_Akun: 'A01', Catatan: 'Akumulasi Kebutuhan Rumah Ags', Nominal: 1905000,  Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-007', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-16 14:15:00' },
      { ID_Transaksi: 'TX-008', Tanggal: '2026-08-18', Tipe: 'Expense', Kategori: 'Uang Pribadi',           ID_Akun: 'A04', Catatan: 'Akumulasi Uang Pribadi Ags',    Nominal: 2178000,  Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-008', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-18 11:20:00' },
      { ID_Transaksi: 'TX-009', Tanggal: '2026-08-25', Tipe: 'Income',  Kategori: 'Gaji',                   ID_Akun: 'A01', Catatan: 'Gaji Bulanan',                  Nominal: 15000000, Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-009', No_Ref: 'REF-GAJI-2608', Status: 'ACTIVE', Updated_At: '2026-08-25 09:00:00' },
      { ID_Transaksi: 'TX-010', Tanggal: '2026-08-27', Tipe: 'Expense', Kategori: 'Kebutuhan Rumah Tangga', ID_Akun: 'A01', Catatan: 'Makan siang',                   Nominal: 151000,   Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-010', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-27 12:30:00' },
      { ID_Transaksi: 'TX-011', Tanggal: '2026-08-27', Tipe: 'Expense', Kategori: 'Kebutuhan Rumah Tangga', ID_Akun: 'A03', Catatan: 'GrabFood',                      Nominal: 89000,    Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-011', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-27 19:10:00' },
      { ID_Transaksi: 'TX-012', Tanggal: '2026-08-28', Tipe: 'Expense', Kategori: 'Uang Pribadi',           ID_Akun: 'A01', Catatan: 'Top up',                        Nominal: 286000,   Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-012', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-28 15:40:00' },
      { ID_Transaksi: 'TX-013', Tanggal: '2026-08-29', Tipe: 'Expense', Kategori: 'Uang Pribadi',           ID_Akun: 'A01', Catatan: 'Nonton',                        Nominal: 73000,    Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-013', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-29 19:45:00' },
      { ID_Transaksi: 'TX-014', Tanggal: '2026-08-29', Tipe: 'Expense', Kategori: 'Kebutuhan Rumah Tangga', ID_Akun: 'A01', Catatan: 'Skincare',                      Nominal: 207000,   Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-014', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-29 20:05:00' },
      { ID_Transaksi: 'TX-015', Tanggal: '2026-08-30', Tipe: 'Expense', Kategori: 'Hiburan & Gaya Hidup',   ID_Akun: 'A01', Catatan: 'Bensin',                        Nominal: 178000,   Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-015', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-30 09:20:00' },
      { ID_Transaksi: 'TX-016', Tanggal: '2026-08-30', Tipe: 'Expense', Kategori: 'Uang Pribadi',           ID_Akun: 'A04', Catatan: 'Belanja mingguan',              Nominal: 45000,    Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-016', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-30 11:00:00' },
      { ID_Transaksi: 'TX-017', Tanggal: '2026-08-30', Tipe: 'Expense', Kategori: 'Uang Pribadi',           ID_Akun: 'A01', Catatan: 'Makan siang',                   Nominal: 71000,    Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-017', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-30 13:15:00' },
      { ID_Transaksi: 'TX-018', Tanggal: '2026-08-31', Tipe: 'Expense', Kategori: 'Hiburan & Gaya Hidup',   ID_Akun: 'A03', Catatan: 'Makan siang',                   Nominal: 256000,   Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-018', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-31 12:15:00' },
      { ID_Transaksi: 'TX-019', Tanggal: '2026-08-31', Tipe: 'Expense', Kategori: 'Kebutuhan Rumah Tangga', ID_Akun: 'A01', Catatan: 'Jajan',                         Nominal: 35000,    Transfer_Group_ID: '',                ID_Batch: 'SEED-TX-019', No_Ref: '',              Status: 'ACTIVE', Updated_At: '2026-08-31 14:00:00' },
      { ID_Transaksi: 'TX-020', Tanggal: '2026-08-31', Tipe: 'Expense', Kategori: 'Transfer',               ID_Akun: 'A01', Catatan: 'To GoPay',                      Nominal: 500000,   Transfer_Group_ID: 'TRF-20260831-01', ID_Batch: 'SEED-TRF-01', No_Ref: 'REF-TRF-01',    Status: 'ACTIVE', Updated_At: '2026-08-31 10:10:00' },
      { ID_Transaksi: 'TX-021', Tanggal: '2026-08-31', Tipe: 'Income',  Kategori: 'Transfer',               ID_Akun: 'A03', Catatan: 'From BCA',                      Nominal: 500000,   Transfer_Group_ID: 'TRF-20260831-01', ID_Batch: 'SEED-TRF-01', No_Ref: 'REF-TRF-01',    Status: 'ACTIVE', Updated_At: '2026-08-31 10:10:01' }
    ],
    tren_6_bulan_default: [
      { bulan: '2026-03', label: "Mar '26", income: 0,        expense: 0,        net: 0 },
      { bulan: '2026-04', label: "Apr '26", income: 0,        expense: 0,        net: 0 },
      { bulan: '2026-05', label: "Mei '26", income: 0,        expense: 0,        net: 0 },
      { bulan: '2026-06', label: "Jun '26", income: 15000000, expense: 0,        net: 15000000 },
      { bulan: '2026-07', label: "Jul '26", income: 15000000, expense: 8642000,  net: 6358000 },
      { bulan: '2026-08', label: "Ags '26", income: 15000000, expense: 10379000, net: 4621000 }
    ],
    pengaturan_app: [
      { Key: 'NAMA_SAPAAN',             Value: 'Boss!',                  Keterangan: 'Nama panggilan di header sapaan' },
      { Key: 'TARGET_SKOR_HEALTHY',     Value: '85',                     Keterangan: 'Ambang minimal skor Healthy' },
      { Key: 'TARGET_SKOR_WARNING',     Value: '60',                     Keterangan: 'Ambang minimal skor Warning' },
      { Key: 'DEFAULT_BULAN_AKTIF',     Value: '2026-08',                Keterangan: 'Bulan default Rekap_Dashboard!B2' },
      { Key: 'MODE_TAMPILAN',           Value: 'light',                  Keterangan: 'Tema default (light/dark)' },
      { Key: 'TIMEZONE',                Value: 'Asia/Makassar',          Keterangan: 'Zona waktu aplikasi (WITA / UTC+8)' },
      { Key: 'CURRENCY',                Value: 'IDR',                    Keterangan: 'Mata uang tampilan' },
      { Key: 'VERSI_APP',               Value: 'Launa Finance Pro V2.0', Keterangan: 'Versi Launa Finance Pro' },
      { Key: 'TARGET_ALOKASI_KAS_PCT',  Value: '20',                     Keterangan: 'Target alokasi Kas Cair (%)' },
      { Key: 'TARGET_ALOKASI_YIELD_PCT',Value: '70',                     Keterangan: 'Target alokasi Aset Arus Kas / Yield (%)' },
      { Key: 'TARGET_ALOKASI_EMAS_PCT', Value: '10',                     Keterangan: 'Target alokasi Emas / Non-Yield (%)' },
      { Key: 'ASUMSI_YIELD_BERSIH_PCT', Value: '6',                      Keterangan: 'Asumsi yield bersih tahunan untuk Target Aset FF (%)' }
    ],
    // Dataset Demo Neraca & Investasi V2.0 (terekonsiliasi 100%, selisih = 0)
    demo_balance_sheet: {
      kas_cair: 15000000,
      cc_used: 2000000,
      cc_due_day: '10',
      income_aktif: 17965500,
      expense_rutin_hidup: 16351961
    },
    demo_portofolio_investasi: [
      {
        ID_Aset: 'AST-DEMO-01',
        Nama_Aset: 'RDPU Pasar Uang',
        Jenis: 'Reksadana',
        Kelas_Aset: 'RDPU',
        Platform: 'Bibit',
        Tipe_Cashflow: 'Akumulasi NAB',
        Unit: 10000,
        Harga_Beli_Rata: 1440,
        Harga_Sekarang: 1500,
        Modal_Beli: 14400000,
        Nilai_Saat_Ini: 15000000,
        Gain_Loss: 600000,
        Gain_Loss_Pct: 4.2,
        Est_Yield_Bln_Net: 55000,
        Likuiditas: 'Cair',
        Tgl_Update: '2026-12-28',
        Status: 'ACTIVE'
      },
      {
        ID_Aset: 'AST-DEMO-02',
        Nama_Aset: 'Saham / SBN Produktif',
        Jenis: 'Obligasi',
        Kelas_Aset: 'SBN/Obligasi',
        Platform: 'Stockbit',
        Tipe_Cashflow: 'Yield Tunai',
        Unit: 10000,
        Harga_Beli_Rata: 1400,
        Harga_Sekarang: 1500,
        Modal_Beli: 14000000,
        Nilai_Saat_Ini: 15000000,
        Gain_Loss: 1000000,
        Gain_Loss_Pct: 7.1,
        Est_Yield_Bln_Net: 120000,
        Likuiditas: 'Menengah',
        Tgl_Update: '2026-12-28',
        Status: 'ACTIVE'
      },
      {
        ID_Aset: 'AST-DEMO-03',
        Nama_Aset: 'Emas Antam (LM)',
        Jenis: 'Emas',
        Kelas_Aset: 'Emas/LM',
        Platform: 'Pegadaian',
        Tipe_Cashflow: 'Non-Yield',
        Unit: 2.5,
        Harga_Beli_Rata: 1850000,
        Harga_Sekarang: 2000000,
        Modal_Beli: 4625000,
        Nilai_Saat_Ini: 5000000,
        Gain_Loss: 375000,
        Gain_Loss_Pct: 8.1,
        Est_Yield_Bln_Net: 0,
        Likuiditas: 'Menengah',
        Tgl_Update: '2026-11-10',
        Status: 'ACTIVE'
      }
    ],
    demo_liabilitas: [
      {
        ID_Liabilitas: 'LIA-DEMO-01',
        Nama: 'Cicilan Motor',
        Kategori: 'Kredit_Kendaraan',
        Pokok_Awal: 20000000,
        Sisa_Pokok: 8000000,
        Cicilan_Bulanan: 1000000,
        Bunga_Pct_Thn: 12,
        Tenor_Sisa_Bln: 9,
        Tgl_Jatuh_Tempo: '15',
        ID_Tagihan_Rutin: '',
        Status: 'ACTIVE',
        Updated_At: '2026-12-28 10:00:00'
      }
    ],
    demo_snapshots: [
      { Periode: '2026-07', Tgl_Rekam: '2026-07-31', Kas_Cair: 8000000,  Invest_Yield: 16000000, Invest_NonYield: 4000000, Liab_CC: 2000000, Liab_Cicilan: 13000000, Total_Aset: 28000000, Total_Liabilitas: 15000000, Net_Worth: 13000000, Income_Aktif: 17965500, Income_Pasif: 95000,  Expense_Rutin: 16800000, DTA_Pct: 53.6, FF_Ratio_Pct: 0.57 },
      { Periode: '2026-08', Tgl_Rekam: '2026-08-31', Kas_Cair: 9000000,  Invest_Yield: 19000000, Invest_NonYield: 4000000, Liab_CC: 2000000, Liab_Cicilan: 12000000, Total_Aset: 32000000, Total_Liabilitas: 14000000, Net_Worth: 18000000, Income_Aktif: 17965500, Income_Pasif: 110000, Expense_Rutin: 16900000, DTA_Pct: 43.8, FF_Ratio_Pct: 0.65 },
      { Periode: '2026-09', Tgl_Rekam: '2026-09-30', Kas_Cair: 10000000, Invest_Yield: 22000000, Invest_NonYield: 4000000, Liab_CC: 2000000, Liab_Cicilan: 11000000, Total_Aset: 36000000, Total_Liabilitas: 13000000, Net_Worth: 23000000, Income_Aktif: 17965500, Income_Pasif: 125000, Expense_Rutin: 17050000, DTA_Pct: 36.1, FF_Ratio_Pct: 0.73 },
      { Periode: '2026-10', Tgl_Rekam: '2026-10-31', Kas_Cair: 11000000, Invest_Yield: 24000000, Invest_NonYield: 5000000, Liab_CC: 2000000, Liab_Cicilan: 10000000, Total_Aset: 40000000, Total_Liabilitas: 12000000, Net_Worth: 28000000, Income_Aktif: 17965500, Income_Pasif: 140000, Expense_Rutin: 17150000, DTA_Pct: 30.0, FF_Ratio_Pct: 0.82 },
      { Periode: '2026-11', Tgl_Rekam: '2026-11-30', Kas_Cair: 13000000, Invest_Yield: 27000000, Invest_NonYield: 5000000, Liab_CC: 2000000, Liab_Cicilan: 9000000,  Total_Aset: 45000000, Total_Liabilitas: 11000000, Net_Worth: 34000000, Income_Aktif: 17965500, Income_Pasif: 155000, Expense_Rutin: 17250000, DTA_Pct: 24.4, FF_Ratio_Pct: 0.90 },
      { Periode: '2026-12', Tgl_Rekam: '2026-12-29', Kas_Cair: 15000000, Invest_Yield: 30000000, Invest_NonYield: 5000000, Liab_CC: 2000000, Liab_Cicilan: 8000000,  Total_Aset: 50000000, Total_Liabilitas: 10000000, Net_Worth: 40000000, Income_Aktif: 17965500, Income_Pasif: 175000, Expense_Rutin: 17351961, DTA_Pct: 20.0, FF_Ratio_Pct: 1.01 }
    ]
  });

  function cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  }
/* =========================================================================
   * 4. STATE TERPUSAT, MODE, BULAN AKTIF & REKALKULASI LOKAL + AI INSIGHT
   * ========================================================================= */
  const savedFilter = FF.storageGetJSON(FF.STORAGE_KEYS.FILTER_STATE, {}) || {};
  const initApiUrl = String(FF.storageGet(FF.STORAGE_KEYS.API_URL, '') || '').trim();
  const initApiToken = String(FF.storageGet(FF.STORAGE_KEYS.API_TOKEN, '') || '').trim();
  const initHasCreds = Boolean(initApiUrl && initApiToken);

  // Pelacakan internal (in-memory) agar pergantian Demo <-> Live & URL aman tanpa membocorkan token
  let lastResolvedMode = initHasCreds ? 'live' : 'demo';
  let lastLiveApiUrl = '';
  let lastLiveApiToken = '';

  function isValidYm(ym) {
    return /^\d{4}-\d{2}$/.test(String(ym || '').trim());
  }

  function syncModeState(mode) {
    const normalized = mode === 'live' ? 'live' : 'demo';
    FF.state.mode = normalized;
    FF.state.isDemo = normalized === 'demo';
    return normalized;
  }

  function syncMonthFields(ym, opts) {
    const options = opts || {};
    const target = isValidYm(ym)
      ? String(ym).trim()
      : (isValidYm(FF.state.bulanAktif) ? FF.state.bulanAktif : FF.DEMO_MONTH);

    FF.state.bulanAktif = target;
    FF.state.bulan_aktif = target;
    FF.state.active_month = target;
    FF.state.activeMonth = target;

    if (!isValidYm(FF.state.baseBulanAktif) || FF.state.periodToggle === 'current' || options.syncAllMonths) {
      FF.state.baseBulanAktif = target;
    }
    if (!isValidYm(FF.state.laporanMonth) || options.syncAllMonths) {
      FF.state.laporanMonth = target;
      FF.state.laporan_month = target;
    }
    if (!isValidYm(FF.state.budgetMonth) || options.syncAllMonths) {
      FF.state.budgetMonth = target;
      FF.state.budget_month = target;
    }
    return target;
  }

  function createEmptyTxPage() {
    return {
      items: [],
      total: 0,
      total_rows: 0,
      page: 1,
      page_size: 12,
      total_pages: 1,
      sum_income: 0,
      sum_expense: 0
    };
  }

  FF.state = {
    mode: initHasCreds ? 'live' : 'demo',
    isDemo: !initHasCreds,
    isSyncing: false,
    isSubmitting: false,
    activePage: 'dashboard',
    apiUrl: initApiUrl,
    apiToken: initApiToken,
    themeMode: FF.storageGet(FF.STORAGE_KEYS.THEME_MODE, 'light') === 'dark' ? 'dark' : 'light',
    hideBalances: FF.storageGet(FF.STORAGE_KEYS.HIDE_BALANCES, '0') === '1',

    // Alias bulan aktif diseragamkan via syncMonthFields()
    baseBulanAktif: FF.DEMO_MONTH,
    bulanAktif: FF.DEMO_MONTH,
    bulan_aktif: FF.DEMO_MONTH,
    active_month: FF.DEMO_MONTH,
    activeMonth: FF.DEMO_MONTH,
    periodToggle: 'current',
    laporanMonth: FF.DEMO_MONTH,
    laporan_month: FF.DEMO_MONTH,
    budgetMonth: FF.DEMO_MONTH,
    budget_month: FF.DEMO_MONTH,

    riwayatFilter: {
      tipe: String(savedFilter.tipe || 'ALL').toUpperCase(),
      periode: String(savedFilter.periode || 'CURRENT').toUpperCase(),
      q: '',
      page: 1,
      page_size: [10, 20, 50, 100, 200].includes(Number(savedFilter.page_size)) ? Number(savedFilter.page_size) : 50
    },
    laporanPage: 1,

    master_akun: [],
    master_kategori: [],
    log_transaksi: [],
    log_transaksi_all: [],
    log_transaksi_bulan_ini: [],
    goals_tabungan: [],
    log_mutasi_goal: [],
    tagihan_rutin: [],
    portofolio_investasi: [],
    liabilitas: [],
    snapshots: [],
    balance_sheet_summary: null,
    budgeting_bulanan: [],
    pengaturan_app: [],

    dashboard_kpi: {},
    pengeluaran_kategori: [],
    tren_6_bulan: [],
    ai_insights: [],

    riwayatData: createEmptyTxPage(),
    laporanData: createEmptyTxPage(),

    charts: {},
    _demoMutator: null
  };

  FF.setMode = function (mode) {
    return syncModeState(mode);
  };

  FF.isLiveMode = function () {
    return Boolean(FF.state.mode === 'live' && FF.state.apiUrl && FF.state.apiToken);
  };

  FF.getActiveMonth = function (scope) {
    const st = FF.state;
    const sc = String(scope || 'active').toLowerCase();
    if (sc === 'base' && isValidYm(st.baseBulanAktif)) return st.baseBulanAktif;
    if (sc === 'laporan' && isValidYm(st.laporanMonth || st.laporan_month)) {
      return st.laporanMonth || st.laporan_month;
    }
    if (sc === 'budget' && isValidYm(st.budgetMonth || st.budget_month)) {
      return st.budgetMonth || st.budget_month;
    }
    const candidate = st.bulan_aktif || st.active_month || st.activeMonth || st.bulanAktif || st.baseBulanAktif;
    return isValidYm(candidate) ? String(candidate) : FF.DEMO_MONTH;
  };

  FF.setActiveMonth = function (ym, opts) {
    return syncMonthFields(ym, opts);
  };

  FF.getSetting = function (key, fallback) {
    const fb = fallback === undefined ? '' : fallback;
    const targetKey = String(key || '').trim().toLowerCase();
    if (!targetKey) return fb;

    const raw = FF.state.pengaturan_app;
    if (Array.isArray(raw)) {
      const found = raw.find(function (r) {
        if (!r || typeof r !== 'object') return false;
        const rowKey = r.Key !== undefined ? r.Key : (r.key !== undefined ? r.key : '');
        return String(rowKey).trim().toLowerCase() === targetKey;
      });
      if (!found) return fb;
      const val = found.Value !== undefined ? found.Value : found.value;
      return val !== undefined && val !== null && val !== '' ? String(val) : fb;
    }

    if (raw && typeof raw === 'object') {
      const keys = Object.keys(raw);
      for (let i = 0; i < keys.length; i++) {
        if (keys[i].trim().toLowerCase() === targetKey) {
          const val = raw[keys[i]];
          return val !== undefined && val !== null && val !== '' ? String(val) : fb;
        }
      }
    }
    return fb;
  };

  FF.getAccountName = function (idAkun) {
    const target = String(idAkun || '').trim();
    if (!target) return '-';
    const list = FF.state.master_akun || [];
    const activeMatch = list.find(function (a) {
      return FF.isActiveRecord(a) && String(a.ID_Akun || '').trim() === target;
    });
    if (activeMatch) return activeMatch.Nama_Akun || target;
    const anyMatch = list.find(function (a) {
      return a && String(a.ID_Akun || '').trim() === target;
    });
    return anyMatch ? (anyMatch.Nama_Akun || target) : target;
  };

  FF.getCategoryMeta = function (namaKategori) {
    const target = String(namaKategori || '').trim().toLowerCase();
    const list = FF.state.master_kategori || [];
    const found = target
      ? list.find(function (c) {
          return FF.isActiveRecord(c) && String(c.Nama_Kategori || '').trim().toLowerCase() === target;
        })
      : null;
    if (found) return found;
    const displayName = String(namaKategori || '').trim() || 'Lainnya';
    return {
      Nama_Kategori: displayName,
      Jenis: 'Expense',
      Warna_Hex: '#64748B',
      Ikon_Huruf: displayName.charAt(0).toUpperCase() || '?'
    };
  };

  /* =========================================================================
   * 4B. SINKRONISASI & PENCARIAN TRANSAKSI LINTAS VIEW (DEDUP + SOFT-DELETE)
   * ========================================================================= */
  function collectUniqueActiveTransactions() {
    const st = FF.state;
    const sources = [
      st.log_transaksi_bulan_ini,
      st.log_transaksi_all,
      st.riwayatData && st.riwayatData.items,
      st.laporanData && st.laporanData.items,
      st.log_transaksi
    ];

    const byId = Object.create(null);
    const deletedIds = Object.create(null);
    const noIdRows = [];

    for (let sIdx = 0; sIdx < sources.length; sIdx++) {
      const arr = sources[sIdx];
      if (!Array.isArray(arr)) continue;
      for (let i = 0; i < arr.length; i++) {
        const row = arr[i];
        if (!row || typeof row !== 'object') continue;
        const txId = String(row.ID_Transaksi || '').trim();
        if (!txId) {
          if (FF.isActiveRecord(row)) noIdRows.push(row);
          continue;
        }
        if (!FF.isActiveRecord(row)) {
          deletedIds[txId] = true;
          delete byId[txId];
          continue;
        }
        if (!deletedIds[txId] && !byId[txId]) {
          byId[txId] = row;
        }
      }
    }

    const merged = Object.keys(byId).map(function (id) { return byId[id]; }).concat(noIdRows);
    merged.sort(function (a, b) {
      const tglA = String(a.Tanggal || '');
      const tglB = String(b.Tanggal || '');
      if (tglB !== tglA) return tglB.localeCompare(tglA);
      return String(b.ID_Transaksi || '').localeCompare(String(a.ID_Transaksi || ''));
    });
    return merged;
  }

  FF.getAllUniqueTransactions = function () {
    return collectUniqueActiveTransactions();
  };

  FF.syncTxCaches = function () {
    FF.state.log_transaksi = collectUniqueActiveTransactions();
    return FF.state.log_transaksi;
  };

  FF.findTxById = function (id) {
    const target = String(id || '').trim();
    if (!target) return null;
    const list = collectUniqueActiveTransactions();
    for (let i = 0; i < list.length; i++) {
      if (String(list[i].ID_Transaksi || '').trim() === target) {
        return list[i];
      }
    }
    return null;
  };

  function upsertTxList(targetList, incomingItems) {
    const out = Array.isArray(targetList) ? targetList.slice() : [];
    const indexById = Object.create(null);
    out.forEach(function (row, idx) {
      const id = row && row.ID_Transaksi ? String(row.ID_Transaksi).trim() : '';
      if (id) indexById[id] = idx;
    });
    (Array.isArray(incomingItems) ? incomingItems : []).forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      const id = row.ID_Transaksi ? String(row.ID_Transaksi).trim() : '';
      if (!id) return;
      if (indexById[id] !== undefined) {
        out[indexById[id]] = row;
      } else {
        indexById[id] = out.length;
        out.push(row);
      }
    });
    return out;
  }

  FF.resetDemoData = function () {
    syncModeState('demo');
    lastResolvedMode = 'demo';

    FF.state.master_akun = cloneData(FF.DEMO_SEED.master_akun);
    FF.state.master_kategori = cloneData(FF.DEMO_SEED.master_kategori);
    FF.state.log_transaksi_all = cloneData(FF.DEMO_SEED.log_transaksi);
    FF.state.log_transaksi_bulan_ini = FF.state.log_transaksi_all.filter(function (t) {
      return FF.isActiveRecord(t) && String(t.Tanggal || '').slice(0, 7) === FF.DEMO_MONTH;
    });
    FF.state.goals_tabungan = cloneData(FF.DEMO_SEED.goals_tabungan);
    FF.state.log_mutasi_goal = cloneData(FF.DEMO_SEED.log_mutasi_goal);
    FF.state.tagihan_rutin = cloneData(FF.DEMO_SEED.tagihan_rutin);
    FF.state.portofolio_investasi = cloneData(FF.DEMO_SEED.demo_portofolio_investasi || FF.DEMO_SEED.portofolio_investasi || []);
    FF.state.liabilitas = cloneData(FF.DEMO_SEED.demo_liabilitas || []);
    FF.state.snapshots = cloneData(FF.DEMO_SEED.demo_snapshots || []);
    FF.state.budgeting_bulanan = cloneData(FF.DEMO_SEED.budgeting_bulanan);
    FF.state.pengaturan_app = cloneData(FF.DEMO_SEED.pengaturan_app);

    FF.state.riwayatData = createEmptyTxPage();
    FF.state.laporanData = createEmptyTxPage();
    FF.state.laporanPage = 1;
    FF.state.periodToggle = 'current';
    syncMonthFields(FF.DEMO_MONTH, { syncAllMonths: true });
    FF.recalcDemoMetrics();
  };

  function calcPct0to100(num, den) {
    const d = FF.safeNum(den, 0);
    if (d <= 0) return 0;
    const res = (FF.safeNum(num, 0) / d) * 100;
    return Number.isFinite(res) ? Number(res.toFixed(1)) : 0;
  }

  FF.buildAiInsights = function () {
    const kpi = FF.state.dashboard_kpi || {};
    const rasio = FF.safeNum(kpi.rasio_tabungan_pct, 0);
    const insights = [];

    insights.push({
      icon: '🔥',
      text: 'Kamu sudah mencapai ' + FF.fmtPct(rasio) + ' saving rate bulan ini. ' +
        (rasio >= 20 ? 'Pertahankan!' : 'Coba kurangi pos fleksibel agar bisa menembus 20.0%.')
    });

    const cats = FF.state.pengeluaran_kategori || [];
    if (cats.length > 0) {
      const top = cats[0];
      insights.push({
        icon: '💡',
        text: 'Kategori ' + top.nama_kategori + ' adalah pengeluaran terbesar (' +
          FF.fmtPct(top.persen_pct) + ').'
      });
    } else {
      insights.push({
        icon: '💡',
        text: 'Belum ada pengeluaran tercatat pada bulan ini.'
      });
    }

    const activeGoals = (FF.state.goals_tabungan || []).filter(FF.isActiveRecord);
    const unfinished = activeGoals.filter(function (g) { return FF.safeNum(g.Progres_Pct, 0) < 100; });
    if (unfinished.length > 0) {
      insights.push({
        icon: '🎯',
        text: 'Fokus tabungan bulan ini: ' + unfinished[0].Nama_Goal + '. You can do it!'
      });
    } else if (activeGoals.length > 0) {
      insights.push({
        icon: '🎯',
        text: 'Seluruh target tabungan aktif sudah mencapai 100.0%!'
      });
    } else {
      insights.push({
        icon: '🎯',
        text: 'Belum ada target aktif. Buat target baru di menu Target Tabungan.'
      });
    }

    FF.state.ai_insights = insights;
    return insights;
  };

  FF.recalcDemoMetrics = function () {
    const st = FF.state;
    const bm = FF.getActiveMonth('active');
    const prevBm = FF.shiftMonth(bm, -1);
    const refDate = (st.mode === 'demo' && bm === FF.DEMO_MONTH) ? FF.DEMO_REF_DATE : FF.todayWita();

    const allActiveTx = (st.log_transaksi_all || []).filter(FF.isActiveRecord);
    const netByAcc = Object.create(null);

    allActiveTx.forEach(function (t) {
      const nom = FF.safeNum(t.Nominal, 0);
      const tipeUpper = String(t.Tipe || '').trim().toUpperCase();
      const delta = tipeUpper === 'INCOME' ? nom : -nom;
      netByAcc[t.ID_Akun] = (netByAcc[t.ID_Akun] || 0) + delta;
    });

    let totalSaldoNonUtang = 0;
    let totalKewajibanCC = 0;

    (st.master_akun || []).forEach(function (a) {
      if (!FF.isActiveRecord(a)) return;
      a.Saldo_Saat_Ini = FF.safeNum(a.Saldo_Awal, 0) + (netByAcc[a.ID_Akun] || 0);
      if (a.Tipe === 'Kartu Kredit') {
        totalKewajibanCC += a.Saldo_Saat_Ini;
      } else {
        totalSaldoNonUtang += a.Saldo_Saat_Ini;
      }
    });

    (st.master_akun || []).forEach(function (a) {
      if (!FF.isActiveRecord(a)) return;
      if (a.Tipe === 'Kartu Kredit' || totalSaldoNonUtang <= 0) {
        a.Porsi_Pct = 0.0;
      } else {
        a.Porsi_Pct = calcPct0to100(a.Saldo_Saat_Ini, totalSaldoNonUtang);
      }
    });

    // Mutasi Goals
    const goalTotals = Object.create(null);
    (st.log_mutasi_goal || []).forEach(function (m) {
      if (!FF.isActiveRecord(m)) return;
      const arah = String(m.Arah || '').trim().toUpperCase();
      const d = arah === 'ADD' ? FF.safeNum(m.Nominal, 0) : -FF.safeNum(m.Nominal, 0);
      goalTotals[m.ID_Goal] = (goalTotals[m.ID_Goal] || 0) + d;
    });
    (st.goals_tabungan || []).forEach(function (g) {
      if (!FF.isActiveRecord(g)) return;
      g.Nominal_Terkumpul = Math.max(0, goalTotals[g.ID_Goal] || 0);
      g.Progres_Pct = calcPct0to100(g.Nominal_Terkumpul, g.Nominal_Target);
    });

    // Tagihan & Sisa_Hari dinamis konsisten dengan refDate (tanpa hardcode -103/-108/-98)
    let totalTagCC = 0;
    let totalTagRutin = 0;
    (st.tagihan_rutin || []).forEach(function (b) {
      if (!FF.isActiveRecord(b)) return;
      b.Sisa_Hari = FF.daysBetweenDates(refDate, b.Tgl_Jatuh_Tempo);
      if (String(b.Status_Bayar || '').trim().toLowerCase() === 'pending') {
        if (b.Jenis === 'CC_PayLater') totalTagCC += FF.safeNum(b.Nominal, 0);
        else totalTagRutin += FF.safeNum(b.Nominal, 0);
      }
    });
    const totalTagPending = totalTagCC + totalTagRutin;

    // Investasi
    let totalInvestasi = 0;
    (st.portofolio_investasi || []).forEach(function (p) {
      if (!FF.isActiveRecord(p)) return;
      p.Nilai_Saat_Ini = FF.safeNum(p.Unit, 0) * FF.safeNum(p.Harga_Sekarang, 0);
      p.Modal_Beli = FF.safeNum(p.Unit, 0) * FF.safeNum(p.Harga_Beli_Rata, 0);
      p.Gain_Loss = p.Nilai_Saat_Ini - p.Modal_Beli;
      p.Gain_Loss_Pct = calcPct0to100(p.Gain_Loss, p.Modal_Beli);
      totalInvestasi += p.Nilai_Saat_Ini;
    });

    // Budgeting
    (st.budgeting_bulanan || []).forEach(function (bd) {
      if (!FF.isActiveRecord(bd)) return;
      let realisasi = 0;
      allActiveTx.forEach(function (t) {
        if (
          String(t.Tanggal || '').slice(0, 7) === bd.Bulan_YYYY_MM &&
          String(t.Tipe || '').trim().toUpperCase() === 'EXPENSE' &&
          !FF.isExcludedFromCashflow(t) &&
          String(t.Kategori || '').trim().toLowerCase() === String(bd.Nama_Kategori || '').trim().toLowerCase()
        ) {
          realisasi += FF.safeNum(t.Nominal, 0);
        }
      });
      bd.Realisasi = realisasi;
      bd.Sisa = FF.safeNum(bd.Batas_Budget, 0) - realisasi;
      bd.Persen_Pakai = calcPct0to100(realisasi, bd.Batas_Budget);
    });

    // Cashflow bulan aktif & bulan lalu (Transfer & Penyesuaian Saldo dikecualikan)
    const txCur = allActiveTx.filter(function (t) { return String(t.Tanggal || '').slice(0, 7) === bm; });
    const txPrev = allActiveTx.filter(function (t) { return String(t.Tanggal || '').slice(0, 7) === prevBm; });
    st.log_transaksi_bulan_ini = txCur.slice();

    let incCur = 0;
    let expCur = 0;
    const catMap = Object.create(null);
    txCur.forEach(function (t) {
      if (FF.isExcludedFromCashflow(t)) return;
      const n = FF.safeNum(t.Nominal, 0);
      const tipeUpper = String(t.Tipe || '').trim().toUpperCase();
      if (tipeUpper === 'INCOME') incCur += n;
      else if (tipeUpper === 'EXPENSE') {
        expCur += n;
        const kat = String(t.Kategori || 'Lainnya').trim();
        catMap[kat] = (catMap[kat] || 0) + n;
      }
    });

    let incPrev = 0;
    let expPrev = 0;
    txPrev.forEach(function (t) {
      if (FF.isExcludedFromCashflow(t)) return;
      const n = FF.safeNum(t.Nominal, 0);
      const tipeUpper = String(t.Tipe || '').trim().toUpperCase();
      if (tipeUpper === 'INCOME') incPrev += n;
      else if (tipeUpper === 'EXPENSE') expPrev += n;
    });

    const surplusCur = incCur - expCur;
    const rasioCur = calcPct0to100(surplusCur, incCur);
    const rasioPrev = calcPct0to100(incPrev - expPrev, incPrev);
    const deltaExpPct = expPrev > 0 ? Number((((expCur - expPrev) / expPrev) * 100).toFixed(1)) : 0;
    const deltaIncPct = incPrev > 0 ? Number((((incCur - incPrev) / incPrev) * 100).toFixed(1)) : 0;
    const deltaRasioPoin = Number((rasioCur - rasioPrev).toFixed(1));

    const nilaiKekayaan = totalSaldoNonUtang + totalKewajibanCC + totalInvestasi;

    const activeGoals = (st.goals_tabungan || []).filter(FF.isActiveRecord);
    const hasOverdue = (st.tagihan_rutin || []).some(function (b) {
      return (
        FF.isActiveRecord(b) &&
        String(b.Status_Bayar || '').trim().toLowerCase() === 'pending' &&
        FF.daysBetweenDates(refDate, b.Tgl_Jatuh_Tempo) < 0
      );
    });

    let skor = 0;
    if (rasioCur >= 30) skor += 40;
    else if (rasioCur >= 20) skor += 30;
    else if (rasioCur >= 10) skor += 20;
    else if (rasioCur > 0) skor += 10;

    if (surplusCur > 0) skor += 20;
    if (nilaiKekayaan >= totalTagPending && nilaiKekayaan >= 0) skor += 20;
    else if (nilaiKekayaan > 0) skor += 10;
    if (activeGoals.length > 0) skor += 10;
    if (!hasOverdue) skor += 10;

    const healthyMin = FF.safeNum(FF.getSetting('TARGET_SKOR_HEALTHY', '85'), 85);
    const warningMin = FF.safeNum(FF.getSetting('TARGET_SKOR_WARNING', '60'), 60);
    const labelStatus = skor >= healthyMin ? 'Healthy' : (skor >= warningMin ? 'Warning' : 'Critical');

    st.dashboard_kpi = {
      total_saldo_non_utang: totalSaldoNonUtang,
      total_kewajiban_cc: totalKewajibanCC,
      total_nilai_investasi: totalInvestasi,
      nilai_kekayaan: nilaiKekayaan,
      pemasukan_bulan_ini: incCur,
      pengeluaran_bulan_ini: expCur,
      surplus_bulan_ini: surplusCur,
      rasio_tabungan_pct: rasioCur,
      pemasukan_bulan_lalu: incPrev,
      pengeluaran_bulan_lalu: expPrev,
      rasio_tabungan_bulan_lalu_pct: rasioPrev,
      delta_pengeluaran_pct: deltaExpPct,
      delta_pemasukan_pct: deltaIncPct,
      delta_rasio_tabungan_poin: deltaRasioPoin,
      total_tagihan_cc_pending: totalTagCC,
      total_tagihan_rutin_pending: totalTagRutin,
      total_tagihan_pending: totalTagPending,
      jumlah_transaksi_bulan_ini: txCur.length,
      skor_kesehatan: skor,
      label_status_keuangan: labelStatus
    };

    st.pengeluaran_kategori = Object.keys(catMap).map(function (nama) {
      const meta = FF.getCategoryMeta(nama);
      return {
        nama_kategori: nama,
        nominal: catMap[nama],
        persen_pct: calcPct0to100(catMap[nama], expCur),
        warna_hex: meta.Warna_Hex || '#64748B'
      };
    }).sort(function (a, b) { return b.nominal - a.nominal; });

    const tren = [];
    for (let i = 5; i >= 0; i--) {
      const m = FF.shiftMonth(bm, -i);
      let inc = 0;
      let exp = 0;
      allActiveTx.forEach(function (t) {
        if (String(t.Tanggal || '').slice(0, 7) !== m || FF.isExcludedFromCashflow(t)) return;
        const tipeUpper = String(t.Tipe || '').trim().toUpperCase();
        if (tipeUpper === 'INCOME') inc += FF.safeNum(t.Nominal, 0);
        else if (tipeUpper === 'EXPENSE') exp += FF.safeNum(t.Nominal, 0);
      });
      tren.push({
        bulan: m,
        label: FF.formatMonthLabel(m, true),
        income: inc || 0,
        expense: exp || 0,
        net: (inc || 0) - (exp || 0)
      });
    }
    st.tren_6_bulan = tren;
    FF.syncTxCaches();
    FF.buildAiInsights();
  };

  /* =========================================================================
   * 5. NORMALIZER RESPONS BACKEND (SNIP-PROOF SNAKE_CASE / PASCAL_CASE)
   * ========================================================================= */
  function pick(obj, keys, fallback) {
    if (!obj || typeof obj !== 'object') return fallback;
    for (let i = 0; i < keys.length; i++) {
      if (obj[keys[i]] !== undefined && obj[keys[i]] !== null) return obj[keys[i]];
    }
    return fallback;
  }

  function normalizeKpi(raw) {
    const k = raw || {};
    const totalNonUtang = FF.safeNum(pick(k, ['total_saldo_non_utang', 'Total_Saldo_Non_Utang'], 0));
    const totalCC = FF.safeNum(pick(k, ['total_kewajiban_cc', 'Total_Kewajiban_CC'], 0));
    const totalInv = FF.safeNum(pick(k, ['total_nilai_investasi', 'Total_Nilai_Investasi'], 0));
    const computedNetWorth = totalNonUtang + totalCC + totalInv;
    return {
      total_saldo_non_utang: totalNonUtang,
      total_kewajiban_cc: totalCC,
      total_nilai_investasi: totalInv,
      nilai_kekayaan: FF.safeNum(pick(k, ['nilai_kekayaan', 'Nilai_Kekayaan'], computedNetWorth)),
      pemasukan_bulan_ini: FF.safeNum(pick(k, ['pemasukan_bulan_ini', 'Pemasukan_Bulan_Ini'], 0)),
      pengeluaran_bulan_ini: FF.safeNum(pick(k, ['pengeluaran_bulan_ini', 'Pengeluaran_Bulan_Ini'], 0)),
      surplus_bulan_ini: FF.safeNum(pick(k, ['surplus_bulan_ini', 'Surplus_Bulan_Ini'], 0)),
      rasio_tabungan_pct: FF.safeNum(pick(k, ['rasio_tabungan_pct', 'Rasio_Tabungan_Pct'], 0)),
      pemasukan_bulan_lalu: FF.safeNum(pick(k, ['pemasukan_bulan_lalu', 'Pemasukan_Bulan_Lalu'], 0)),
      pengeluaran_bulan_lalu: FF.safeNum(pick(k, ['pengeluaran_bulan_lalu', 'Pengeluaran_Bulan_Lalu'], 0)),
      rasio_tabungan_bulan_lalu_pct: FF.safeNum(pick(k, ['rasio_tabungan_bulan_lalu_pct', 'Rasio_Tabungan_Bulan_Lalu_Pct'], 0)),
      delta_pengeluaran_pct: FF.safeNum(pick(k, ['delta_pengeluaran_pct', 'Delta_Pengeluaran_Pct'], 0)),
      delta_pemasukan_pct: FF.safeNum(pick(k, ['delta_pemasukan_pct', 'Delta_Pemasukan_Pct'], 0)),
      delta_rasio_tabungan_poin: FF.safeNum(pick(k, ['delta_rasio_tabungan_poin', 'Delta_Rasio_Tabungan_Poin'], 0)),
      total_tagihan_cc_pending: FF.safeNum(pick(k, ['total_tagihan_cc_pending', 'Total_Tagihan_CC_Pending'], 0)),
      total_tagihan_rutin_pending: FF.safeNum(pick(k, ['total_tagihan_rutin_pending', 'Total_Tagihan_Rutin_Pending'], 0)),
      total_tagihan_pending: FF.safeNum(pick(k, ['total_tagihan_pending', 'Total_Tagihan_Pending'], 0)),
      jumlah_transaksi_bulan_ini: FF.safeNum(pick(k, ['jumlah_transaksi_bulan_ini', 'Jumlah_Transaksi_Bulan_Ini'], 0)),
      skor_kesehatan: FF.safeNum(pick(k, ['skor_kesehatan', 'Skor_Kesehatan'], 0)),
      label_status_keuangan: String(pick(k, ['label_status_keuangan', 'Label_Status_Keuangan'], 'Warning'))
    };
  }

  function normalizeInitData(data, opts) {
    const options = opts || {};
    const d = data || {};
    const bulan = String(pick(d, ['bulan_aktif', 'Bulan_Aktif', 'active_month'], FF.getActiveMonth('active')));

    syncMonthFields(bulan, options);

    FF.state.master_akun = Array.isArray(d.master_akun) ? d.master_akun : [];
    FF.state.master_kategori = Array.isArray(d.master_kategori) ? d.master_kategori : [];
    FF.state.log_transaksi_bulan_ini = Array.isArray(d.log_transaksi_bulan_ini) ? d.log_transaksi_bulan_ini : [];
    FF.state.goals_tabungan = Array.isArray(d.goals_tabungan) ? d.goals_tabungan : [];
    FF.state.log_mutasi_goal = Array.isArray(d.log_mutasi_goal) ? d.log_mutasi_goal : [];
    FF.state.tagihan_rutin = Array.isArray(d.tagihan_rutin) ? d.tagihan_rutin : [];
    FF.state.portofolio_investasi = Array.isArray(d.portofolio_investasi) ? d.portofolio_investasi : [];
    FF.state.liabilitas = Array.isArray(d.liabilitas) ? d.liabilitas : [];
    FF.state.snapshots = Array.isArray(d.snapshots) ? d.snapshots : [];
    FF.state.balance_sheet_summary = (d.balance_sheet_summary && typeof d.balance_sheet_summary === 'object') ? d.balance_sheet_summary : null;
    FF.state.budgeting_bulanan = Array.isArray(d.budgeting_bulanan) ? d.budgeting_bulanan : [];
    FF.state.pengaturan_app = Array.isArray(d.pengaturan_app)
      ? d.pengaturan_app
      : (d.pengaturan_app && typeof d.pengaturan_app === 'object' ? d.pengaturan_app : []);

    // Sinkronisasi log_transaksi_all & bersihkan cache sumber lama saat ganti URL/mode
    if (options.resetTxCache) {
      FF.state.log_transaksi_all = [];
      FF.state.riwayatData = createEmptyTxPage();
      FF.state.laporanData = createEmptyTxPage();
    }

    if (Array.isArray(d.log_transaksi_all)) {
      FF.state.log_transaksi_all = d.log_transaksi_all.slice();
    } else if (Array.isArray(d.log_transaksi)) {
      FF.state.log_transaksi_all = d.log_transaksi.slice();
    } else {
      const otherMonths = (FF.state.log_transaksi_all || []).filter(function (row) {
        return row && String(row.Tanggal || '').slice(0, 7) !== FF.state.bulanAktif;
      });
      FF.state.log_transaksi_all = otherMonths.concat(FF.state.log_transaksi_bulan_ini);
    }

    FF.state.dashboard_kpi = normalizeKpi(d.dashboard_kpi);
    FF.state.pengeluaran_kategori = (Array.isArray(d.pengeluaran_kategori) ? d.pengeluaran_kategori : []).map(function (c) {
      const nama = String(pick(c, ['Kategori', 'nama_kategori', 'Nama_Kategori', 'kategori'], 'Lainnya'));
      const meta = FF.getCategoryMeta(nama);
      return {
        nama_kategori: nama,
        nominal: FF.safeNum(pick(c, ['Nominal', 'nominal', 'Total', 'total'], 0)),
        persen_pct: FF.safeNum(pick(c, ['Persen_Pct', 'persen_pct', 'Porsi_Pct', 'porsi_pct'], 0)),
        warna_hex: String(pick(c, ['Warna_Hex', 'warna_hex'], meta.Warna_Hex || '#64748B'))
      };
    });

    FF.state.tren_6_bulan = (Array.isArray(d.tren_6_bulan) ? d.tren_6_bulan : []).map(function (r) {
      const bln = String(pick(r, ['bulan', 'Bulan', 'Bulan_YYYY_MM'], ''));
      const inc = FF.safeNum(pick(r, ['income', 'Income', 'pemasukan', 'Pemasukan'], 0));
      const exp = FF.safeNum(pick(r, ['expense', 'Expense', 'pengeluaran', 'Pengeluaran'], 0));
      return {
        bulan: bln,
        label: String(pick(r, ['label', 'Label'], FF.formatMonthLabel(bln, true))),
        income: inc,
        expense: exp,
        net: FF.safeNum(pick(r, ['net', 'Net', 'surplus', 'Surplus'], inc - exp))
      };
    });

    FF.syncTxCaches();
    FF.buildAiInsights();
  }

  function normalizeTxResponse(raw, fallbackPageSize) {
    const d = raw || {};
    const totalVal = FF.safeNum(pick(d, ['total', 'total_rows'], 0));
    const pageSize = Math.max(1, FF.safeNum(pick(d, ['page_size', 'limit'], fallbackPageSize || 12)));
    const totalPages = Math.max(1, FF.safeNum(pick(d, ['total_pages'], Math.ceil(totalVal / pageSize))));
    return {
      items: Array.isArray(d.items) ? d.items : [],
      total: totalVal,
      total_rows: FF.safeNum(pick(d, ['total_rows', 'total'], totalVal)),
      page: Math.max(1, FF.safeNum(pick(d, ['page'], 1))),
      page_size: pageSize,
      total_pages: totalPages,
      sum_income: FF.safeNum(pick(d, ['sum_income'], 0)),
      sum_expense: FF.safeNum(pick(d, ['sum_expense'], 0))
    };
  }

  /* =========================================================================
   * 6. TOAST NOTIFICATION (selaras dengan #toastContainer & css/styles.css)
   * ========================================================================= */
  FF.toast = function (msg, type) {
    const safeMsg = FF.redactSensitiveText(msg);
    const container = document.getElementById('toastContainer') || document.getElementById('toast-container');
    if (!container) {
      if (global.console && typeof global.console.info === 'function') {
        global.console.info('[FF Toast][' + (type || 'info') + '] ' + safeMsg);
      }
      return;
    }
    const kind = String(type || 'info').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'info';
    const el = document.createElement('div');
    el.className = 'ff-toast ff-toast-' + kind;
    el.setAttribute('role', 'status');

    const text = document.createElement('span');
    text.textContent = safeMsg;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ff-toast-close';
    closeBtn.setAttribute('aria-label', 'Tutup notifikasi');
    closeBtn.innerHTML = '&times;';

    function dismiss() {
      if (el.parentNode) {
        el.classList.add('is-hiding');
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 200);
      }
    }

    closeBtn.addEventListener('click', dismiss);
    el.appendChild(text);
    el.appendChild(closeBtn);
    container.appendChild(el);
    setTimeout(dismiss, 3600);
  };

  /* =========================================================================
   * 7. ANTREAN OFFLINE (launa_ff_pending_drafts — REDACTED & BEBAS TOKEN)
   * ========================================================================= */
  FF.getPendingDrafts = function () {
    const arr = FF.storageGetJSON(FF.STORAGE_KEYS.PENDING_DRAFTS, []);
    if (!Array.isArray(arr)) return [];
    return arr.map(function (item) {
      if (!item || typeof item !== 'object') return null;
      return {
        id_batch: String(item.id_batch || ''),
        action: String(item.action || '').trim(),
        label: FF.redactSensitiveText(item.label || item.action || ''),
        payload: FF.stripSensitive(item.payload || {}),
        confirm_warning: Boolean(item.confirm_warning),
        status: String(item.status || 'offline'),
        message: FF.redactSensitiveText(item.message || ''),
        queued_at: String(item.queued_at || '')
      };
    }).filter(function (d) { return Boolean(d && d.id_batch); });
  };

  FF.queueDraft = function (draft) {
    if (!draft || !draft.id_batch) return false;
    const list = FF.getPendingDrafts();
    const record = {
      id_batch: String(draft.id_batch),
      action: String(draft.action || '').trim(),
      label: FF.redactSensitiveText(draft.label || draft.action || ''),
      payload: FF.stripSensitive(draft.payload || {}),
      confirm_warning: Boolean(draft.confirm_warning),
      status: String(draft.status || 'offline'),
      message: FF.redactSensitiveText(draft.message || ''),
      queued_at: draft.queued_at || FF.nowTimestampWita()
    };
    const idx = list.findIndex(function (d) { return d.id_batch === record.id_batch; });
    if (idx >= 0) list[idx] = record;
    else list.unshift(record);
    const ok = FF.storageSetJSON(FF.STORAGE_KEYS.PENDING_DRAFTS, list);
    FF.updateDraftBanner();
    return ok;
  };

  FF.removeDraft = function (idBatch) {
    const target = String(idBatch || '').trim();
    const list = FF.getPendingDrafts().filter(function (d) { return d.id_batch !== target; });
    const ok = FF.storageSetJSON(FF.STORAGE_KEYS.PENDING_DRAFTS, list);
    FF.updateDraftBanner();
    return ok;
  };

  FF.updateDraftBanner = function () {
    const banner = document.getElementById('draftBanner') || document.getElementById('draft-banner');
    const countEl = document.getElementById('draftBannerCount') || document.getElementById('draft-banner-count');
    if (!banner) return;
    const count = FF.getPendingDrafts().length;
    banner.hidden = count === 0;
    banner.classList.toggle('hidden', count === 0);
    if (countEl) countEl.textContent = String(count);
  };

  FF.retryPendingDrafts = async function (opts) {
    const snapshot = FF.getPendingDrafts().slice();
    if (!FF.isLiveMode()) {
      return {
        total: snapshot.length,
        sent: 0,
        failed: 0,
        warnings: 0,
        skipped: true,
        reason: 'DEMO_MODE'
      };
    }

    const options = opts || {};
    const summary = { total: snapshot.length, sent: 0, failed: 0, warnings: 0, skipped: false };

    for (let i = 0; i < snapshot.length; i++) {
      const d = snapshot[i];
      if (d.status === 'warning' && !options.includeWarnings) {
        summary.warnings++;
        continue;
      }
      const res = await FF.apiPost(d.action, FF.stripSensitive(d.payload || {}), {
        id_batch: d.id_batch,
        confirm_warning: Boolean(d.confirm_warning),
        draftLabel: d.label || d.action
      });
      if (res && res.status === 'ok') summary.sent++;
      else if (res && res.status === 'warning') summary.warnings++;
      else summary.failed++;
    }
    FF.updateDraftBanner();
    return summary;
  };

  /* =========================================================================
   * 8. CLIENT API (GET / POST text/plain + TIMEOUT + NULL-SAFE JSON)
   * ========================================================================= */
  async function fetchJsonWithTimeout(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, FF.REQUEST_TIMEOUT_MS);
    try {
      const res = await global.fetch(url, Object.assign({}, options, { signal: controller.signal }));
      const rawText = await res.text();
      let json = null;
      try {
        json = JSON.parse(rawText);
      } catch (_parseErr) {
        throw new Error('Respons server bukan JSON valid (HTTP ' + res.status + ').');
      }
      if (!json || typeof json !== 'object' || Array.isArray(json)) {
        throw new Error('Respons server tidak berupa objek JSON valid (HTTP ' + res.status + ').');
      }
      if (!res.ok && !json.status) {
        throw new Error('HTTP ' + res.status + ': gagal menghubungi server.');
      }
      return json;
    } catch (err) {
      const isAbort = err && err.name === 'AbortError';
      const safeMsg = isAbort
        ? 'Koneksi timeout.'
        : FF.redactSensitiveText((err && err.message) || 'Gagal menghubungi server.');
      const wrapped = new Error(safeMsg);
      wrapped.name = isAbort ? 'AbortError' : 'FetchError';
      throw wrapped;
    } finally {
      clearTimeout(timer);
    }
  }

  FF.apiGet = async function (action, params) {
    if (!FF.isLiveMode()) {
      return { status: 'error', code: 'DEMO_MODE', message: 'Koneksi Live belum aktif atau API_URL/API_TOKEN belum diatur.' };
    }
    const cleanAction = String(action || '').trim();
    const safeParams = FF.stripSensitive(params || {});
    const qs = new URLSearchParams();
    qs.set('action', cleanAction);
    qs.set('token', FF.state.apiToken);
    Object.keys(safeParams).forEach(function (k) {
      const v = safeParams[k];
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    const sep = FF.state.apiUrl.indexOf('?') >= 0 ? '&' : '?';
    return fetchJsonWithTimeout(FF.state.apiUrl + sep + qs.toString(), { method: 'GET' });
  };

  /**
   * apiPost(action, payload, opts)
   * - id_batch dan confirm_warning dibaca dari argumen ke-3 (opts)
   * - cleanPayload (untuk _demoMutator, draft offline, & log) 100% bebas token
   * - Token hanya disuntikkan sesaat di wire body HTTP POST ke Web App GAS (doPost)
   */
  FF.apiPost = async function (action, body, opts) {
    const options = opts || {};
    const cleanAction = String(action || '').trim();
    const idBatch = String(options.id_batch || FF.genBatchId()).trim();
    const confirmWarning = Boolean(options.confirm_warning);
    const sanitizedBody = FF.stripSensitive(body && typeof body === 'object' ? body : {});
    const cleanPayload = Object.assign({}, sanitizedBody, {
      action: cleanAction,
      id_batch: idBatch,
      confirm_warning: confirmWarning
    });

    if (!FF.isLiveMode()) {
      if (typeof FF.state._demoMutator === 'function') {
        return FF.state._demoMutator(cleanAction, cleanPayload);
      }
      return { status: 'error', code: 'DEMO_MODE', message: 'Handler demo belum dimuat atau koneksi live belum diatur.' };
    }

    try {
      const wirePayload = Object.assign({}, cleanPayload, {
        token: FF.state.apiToken
      });
      const res = await fetchJsonWithTimeout(FF.state.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(wirePayload)
      });

      if (res && res.status === 'ok') {
        FF.removeDraft(idBatch);
        return res;
      }
      if (res && res.status === 'warning') {
        FF.queueDraft({
          id_batch: idBatch,
          action: cleanAction,
          label: options.draftLabel || cleanAction,
          payload: cleanPayload,
          confirm_warning: false,
          status: 'warning',
          message: FF.redactSensitiveText(res.message || 'Potensi duplikat terdeteksi.')
        });
        return res;
      }
      if (res && res.code === 'UNAUTHORIZED') {
        FF.toast('Token API tidak valid. Periksa menu Pengaturan.', 'error');
      } else {
        FF.toast(FF.redactSensitiveText((res && res.message) || 'Operasi ditolak server.'), 'error');
      }
      return res;
    } catch (err) {
      const allowQueue = options.queueOnOffline !== false && cleanAction !== 'PARSE_RECEIPT';
      const errMsg = FF.redactSensitiveText((err && err.message) || 'Gagal menghubungi server.');
      if (allowQueue) {
        FF.queueDraft({
          id_batch: idBatch,
          action: cleanAction,
          label: options.draftLabel || cleanAction,
          payload: cleanPayload,
          confirm_warning: confirmWarning,
          status: 'offline',
          message: errMsg
        });
        FF.toast('Sinyal bermasalah. Perubahan disimpan di antrean draft.', 'warning');
      } else {
        FF.toast(errMsg, 'error');
      }
      return { status: 'error', code: 'NETWORK_ERROR', message: errMsg };
    }
  };

  /**
   * loadInit(bulan, opts)
   * Mendukung:
   * - FF.loadInit('', { force: true })
   * - FF.loadInit(month, { force: true })
   * - FF.loadInit('', { syncAllMonths: true })
   * - FF.loadInit('', { mode: 'demo', resetDemo: true })
   * - FF.loadInit('', { mode: 'live', force: true, syncAllMonths: true })
   * Di mode Live, WAJIB throw error saat gagal agar rollback URL/token/mode berjalan benar.
   */
  FF.loadInit = async function (bulan, opts) {
    const options = opts || {};
    const requestedBulan = isValidYm(bulan) ? String(bulan).trim() : '';
    const curUrl = String(FF.state.apiUrl || '').trim();
    const curToken = String(FF.state.apiToken || '').trim();
    const hasCreds = Boolean(curUrl && curToken);
    const credChanged = hasCreds && (curUrl !== lastLiveApiUrl || curToken !== lastLiveApiToken);

    const shouldTryLive =
      options.mode === 'live' ||
      (options.mode !== 'demo' && hasCreds && (
        FF.state.mode === 'live' ||
        (options.force === true && credChanged)
      ));

    if (!shouldTryLive) {
      const cameFromLive = lastResolvedMode === 'live';
      syncModeState('demo');
      if (cameFromLive || options.resetDemo === true || FF.state.master_akun.length === 0) {
        FF.resetDemoData();
        if (requestedBulan && options.resetDemo !== true && !cameFromLive) {
          syncMonthFields(requestedBulan, options);
          FF.recalcDemoMetrics();
        }
      } else if (requestedBulan) {
        syncMonthFields(requestedBulan, options);
        FF.recalcDemoMetrics();
      } else {
        FF.recalcDemoMetrics();
      }
      lastResolvedMode = 'demo';
      return { status: 'ok', mode: 'demo', data: FF.state };
    }

    if (!hasCreds) {
      const missingErr = new Error('API_URL dan API_TOKEN wajib diisi untuk mode Live.');
      missingErr.code = 'MISSING_CREDENTIALS';
      FF.toast(missingErr.message, 'error');
      throw missingErr;
    }

    const prevMode = FF.state.mode;
    const prevIsDemo = FF.state.isDemo;
    const prevResolvedMode = lastResolvedMode;
    const shouldResetTxCache = Boolean(prevResolvedMode === 'demo' || credChanged || options.resetTxCache);

    FF.state.isSyncing = true;
    try {
      // Sementara aktifkan mode live agar FF.apiGet dapat memanggil endpoint dengan kredensial baru
      syncModeState('live');
      const queryParams = {};
      if (requestedBulan) queryParams.bulan = requestedBulan;
      if (options.force) queryParams._t = Date.now();

      const res = await FF.apiGet('INIT', queryParams);
      if (!res || res.status !== 'ok' || !res.data || typeof res.data !== 'object') {
        const msg = FF.redactSensitiveText((res && res.message) || 'Gagal memuat data INIT.');
        const apiErr = new Error(msg);
        apiErr.code = (res && res.code) || 'INIT_ERROR';
        throw apiErr;
      }

      lastResolvedMode = 'live';
      lastLiveApiUrl = curUrl;
      lastLiveApiToken = curToken;

      normalizeInitData(res.data, Object.assign({}, options, {
        resetTxCache: shouldResetTxCache
      }));

      return { status: 'ok', mode: 'live', data: res.data };
    } catch (err) {
      FF.state.mode = prevMode === 'live' ? 'live' : 'demo';
      FF.state.isDemo = Boolean(prevIsDemo);
      const safeErr = new Error(FF.redactSensitiveText((err && err.message) || 'Gagal sinkronisasi INIT.'));
      safeErr.code = (err && err.code) || 'INIT_ERROR';
      FF.toast('Gagal sinkronisasi: ' + safeErr.message, 'error');
      throw safeErr;
    } finally {
      FF.state.isSyncing = false;
    }
  };

  function queryDemoTransactions(params) {
    const p = params || {};
    const bulanRaw = String(p.bulan || '').trim();
    const filterByMonth = Boolean(bulanRaw && bulanRaw.toUpperCase() !== 'ALL');
    const tipeNorm = String(p.tipe || 'ALL').trim().toUpperCase();
    const keyword = String(p.q || '').trim().toLowerCase();
    const pageSize = Math.max(1, FF.safeNum(p.page_size || p.limit, 12));
    const page = Math.max(1, FF.safeNum(p.page, 1));

    const baseFiltered = (FF.state.log_transaksi_all || []).filter(function (t) {
      if (!FF.isActiveRecord(t)) return false;
      if (filterByMonth && String(t.Tanggal || '').slice(0, 7) !== bulanRaw) return false;
      if (keyword) {
        const hay = (
          String(t.Kategori || '') + ' ' +
          String(t.Catatan || '') + ' ' +
          FF.getAccountName(t.ID_Akun) + ' ' +
          String(t.No_Ref || '')
        ).toLowerCase();
        if (hay.indexOf(keyword) < 0) return false;
      }
      return true;
    });

    let sumIncome = 0;
    let sumExpense = 0;
    baseFiltered.forEach(function (t) {
      if (FF.isExcludedFromCashflow(t)) return;
      const tipeUpper = String(t.Tipe || '').trim().toUpperCase();
      if (tipeUpper === 'INCOME') sumIncome += FF.safeNum(t.Nominal, 0);
      else if (tipeUpper === 'EXPENSE') sumExpense += FF.safeNum(t.Nominal, 0);
    });

    const finalFiltered = baseFiltered.filter(function (t) {
      if (tipeNorm === 'ALL' || !tipeNorm) return true;
      const katUpper = String(t.Kategori || '').trim().toUpperCase();
      const tipeUpper = String(t.Tipe || '').trim().toUpperCase();
      if (tipeNorm === 'TRANSFER') {
        return katUpper === 'TRANSFER' || tipeUpper === 'TRANSFER';
      }
      if (tipeNorm === 'INCOME' || tipeNorm === 'EXPENSE') {
        return tipeUpper === tipeNorm && !FF.isExcludedFromCashflow(t);
      }
      return tipeUpper === tipeNorm;
    }).sort(function (a, b) {
      const tglA = String(a.Tanggal || '');
      const tglB = String(b.Tanggal || '');
      if (tglB !== tglA) return tglB.localeCompare(tglA);
      return String(b.ID_Transaksi || '').localeCompare(String(a.ID_Transaksi || ''));
    });

    const totalRows = finalFiltered.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    return {
      items: finalFiltered.slice(start, start + pageSize),
      total: totalRows,
      total_rows: totalRows,
      page: safePage,
      page_size: pageSize,
      total_pages: totalPages,
      sum_income: sumIncome,
      sum_expense: sumExpense
    };
  }

  FF.loadTransactions = async function (params) {
    const p = params || {};
    const pageSize = Math.max(1, FF.safeNum(p.page_size || p.limit, 12));
    const bulanRaw = String(p.bulan || '').trim();
    const tipeNorm = String(p.tipe || 'ALL').trim().toUpperCase();

    if (!FF.isLiveMode()) {
      return {
        status: 'ok',
        data: queryDemoTransactions(Object.assign({}, p, {
          bulan: bulanRaw,
          tipe: tipeNorm,
          page_size: pageSize
        }))
      };
    }

    try {
      const res = await FF.apiGet('TRANSACTIONS', {
        bulan: bulanRaw,
        tipe: tipeNorm,
        q: p.q || '',
        page: p.page || 1,
        page_size: pageSize,
        limit: pageSize
      });
      if (!res || res.status !== 'ok') {
        const msg = FF.redactSensitiveText((res && res.message) || 'Gagal memuat riwayat transaksi.');
        FF.toast(msg, 'error');
        return Object.assign({}, res || {}, { status: 'error', message: msg });
      }
      const normalized = normalizeTxResponse(res.data, pageSize);
      FF.state.log_transaksi_all = upsertTxList(FF.state.log_transaksi_all, normalized.items);
      FF.syncTxCaches();
      return { status: 'ok', data: normalized };
    } catch (err) {
      const msg = FF.redactSensitiveText((err && err.message) || 'Gagal memuat transaksi.');
      FF.toast('Gagal memuat transaksi: ' + msg, 'error');
      return { status: 'error', code: 'NETWORK_ERROR', message: msg };
    }
  };

  /* =========================================================================
   * 9. HANDLER MUTASI DEMO LOKAL (_demoMutator — KONTRAS SELARAS code.gs)
   * ========================================================================= */
  function genDemoId(prefix) {
    return prefix + '-D' + Date.now().toString(36).toUpperCase().slice(-5) +
      Math.random().toString(36).toUpperCase().slice(2, 5);
  }

  function stripTransferPrefixDemo(note) {
    const s = String(note || '').trim();
    const idx = s.indexOf(' - ');
    if (/^(To|From)\s+/i.test(s)) {
      return idx !== -1 ? s.slice(idx + 3).trim() : '';
    }
    return s;
  }

  function findDemoTxConflicts(tanggal, tipe, kategori, idAkun, nominal, noRef, idBatch) {
    return (FF.state.log_transaksi_all || []).filter(function (tx) {
      if (!FF.isActiveRecord(tx)) return false;
      if (idBatch && tx.ID_Batch === idBatch) return false;
      if (noRef && tx.No_Ref && String(tx.No_Ref).toLowerCase() === noRef.toLowerCase()) return true;
      return String(tx.Tanggal || '').slice(0, 10) === tanggal &&
        String(tx.Tipe || '').toUpperCase() === String(tipe || '').toUpperCase() &&
        String(tx.Kategori || '').toLowerCase() === String(kategori || '').toLowerCase() &&
        String(tx.ID_Akun || '') === String(idAkun || '') &&
        Math.round(FF.safeNum(tx.Nominal, 0)) === Math.round(FF.safeNum(nominal, 0));
    });
  }

  FF.state._demoMutator = function (action, payload) {
    const st = FF.state;
    const p = payload || {};
    const act = String(action || '').trim().toUpperCase();
    const idBatch = String(p.id_batch || '').trim();
    const confirmWarning = Boolean(p.confirm_warning);
    const nowTs = FF.nowTimestampWita();

    const finish = function (msg, data) {
      FF.recalcDemoMetrics();
      return { status: 'ok', message: msg, data: data || {} };
    };
    const fail = function (code, msg) {
      return { status: 'error', code: code || 'VALIDATION', message: msg };
    };

    const getAcc = function (id) {
      return (st.master_akun || []).find(function (a) {
        return FF.isActiveRecord(a) && String(a.ID_Akun) === String(id);
      });
    };

    if (act === 'CREATE_TX') {
      const tanggal = String(p.Tanggal || '').trim().slice(0, 10);
      const nominal = Math.round(FF.safeNum(p.Nominal, 0));
      const noRef = String(p.No_Ref || '').trim();
      const catatan = String(p.Catatan || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return fail('VALIDATION', 'Tanggal wajib YYYY-MM-DD.');
      if (!(nominal > 0)) return fail('VALIDATION', 'Nominal wajib lebih dari 0.');

      if (idBatch) {
        const dupBatch = (st.log_transaksi_all || []).filter(function (t) { return t.ID_Batch === idBatch; });
        if (dupBatch.length > 0) return finish('Batch sudah tercatat (idempoten).', { transactions: dupBatch, idempotent: true });
      }

      if (p.is_transfer === true) {
        const asal = getAcc(p.ID_Akun_Asal);
        const tujuan = getAcc(p.ID_Akun_Tujuan);
        if (!asal || !tujuan || asal.ID_Akun === tujuan.ID_Akun) {
          return fail('VALIDATION', 'Akun asal & tujuan wajib aktif dan berbeda.');
        }
        if (!confirmWarning) {
          const conflicts = findDemoTxConflicts(tanggal, 'Expense', 'Transfer', asal.ID_Akun, nominal, noRef, idBatch);
          if (conflicts.length > 0) {
            return { status: 'warning', code: 'DUPLICATE_REF_OR_SIMILAR', message: 'Transfer serupa / No_Ref duplikat terdeteksi.', duplicates: conflicts };
          }
        }
        const groupId = genDemoId('TRF');
        const txExp = {
          ID_Transaksi: genDemoId('TX'), Tanggal: tanggal, Tipe: 'Expense', Kategori: 'Transfer',
          ID_Akun: asal.ID_Akun, Catatan: catatan ? ('To ' + tujuan.Nama_Akun + ' - ' + catatan) : ('To ' + tujuan.Nama_Akun),
          Nominal: nominal, Transfer_Group_ID: groupId, ID_Batch: idBatch, No_Ref: noRef, Status: 'ACTIVE', Updated_At: nowTs
        };
        const txInc = {
          ID_Transaksi: genDemoId('TX'), Tanggal: tanggal, Tipe: 'Income', Kategori: 'Transfer',
          ID_Akun: tujuan.ID_Akun, Catatan: catatan ? ('From ' + asal.Nama_Akun + ' - ' + catatan) : ('From ' + asal.Nama_Akun),
          Nominal: nominal, Transfer_Group_ID: groupId, ID_Batch: idBatch, No_Ref: noRef, Status: 'ACTIVE', Updated_At: nowTs
        };
        st.log_transaksi_all.push(txExp, txInc);
        return finish('Transfer 2-sisi berhasil dicatat (Demo).', { Transfer_Group_ID: groupId, transactions: [txExp, txInc] });
      }

      const tipe = String(p.Tipe || '').trim().toLowerCase() === 'income' ? 'Income' : (String(p.Tipe || '').trim().toLowerCase() === 'expense' ? 'Expense' : '');
      const kategori = String(p.Kategori || '').trim();
      const akun = getAcc(p.ID_Akun);
      if (!tipe) return fail('VALIDATION', 'Tipe wajib Income atau Expense.');
      if (!kategori) return fail('VALIDATION', 'Kategori wajib diisi.');
      if (kategori.toLowerCase() === 'transfer') return fail('VALIDATION', 'Gunakan Transfer untuk kategori Transfer.');
      if (!akun) return fail('NOT_FOUND', 'Akun tidak ditemukan atau tidak aktif.');

      if (!confirmWarning) {
        const conflicts = findDemoTxConflicts(tanggal, tipe, kategori, akun.ID_Akun, nominal, noRef, idBatch);
        if (conflicts.length > 0) {
          return { status: 'warning', code: 'DUPLICATE_REF_OR_SIMILAR', message: 'Transaksi serupa / No_Ref duplikat terdeteksi.', duplicates: conflicts };
        }
      }
      const row = {
        ID_Transaksi: genDemoId('TX'), Tanggal: tanggal, Tipe: tipe, Kategori: kategori,
        ID_Akun: akun.ID_Akun, Catatan: catatan, Nominal: nominal, Transfer_Group_ID: '',
        ID_Batch: idBatch, No_Ref: noRef, Status: 'ACTIVE', Updated_At: nowTs
      };
      st.log_transaksi_all.push(row);
      return finish('Transaksi berhasil dicatat (Demo).', { transactions: [row] });
    }

    if (act === 'UPDATE_TX') {
      const target = (st.log_transaksi_all || []).find(function (t) {
        return FF.isActiveRecord(t) && String(t.ID_Transaksi) === String(p.ID_Transaksi || '');
      });
      if (!target) return fail('NOT_FOUND', 'Transaksi tidak ditemukan.');
      const tanggal = p.Tanggal ? String(p.Tanggal).trim().slice(0, 10) : target.Tanggal;
      const nominal = p.Nominal !== undefined && p.Nominal !== '' ? Math.round(FF.safeNum(p.Nominal, 0)) : target.Nominal;
      if (!(nominal > 0)) return fail('VALIDATION', 'Nominal wajib lebih dari 0.');
      const noRef = p.No_Ref !== undefined ? String(p.No_Ref).trim() : target.No_Ref;

      if (target.Transfer_Group_ID) {
        const pair = (st.log_transaksi_all || []).filter(function (t) {
          return FF.isActiveRecord(t) && t.Transfer_Group_ID === target.Transfer_Group_ID;
        });
        const asalRef = pair.find(function (t) { return String(t.Tipe).toUpperCase() === 'EXPENSE'; });
        const tujuanRef = pair.find(function (t) { return String(t.Tipe).toUpperCase() === 'INCOME'; });
        const finalAsal = p.ID_Akun_Asal ? String(p.ID_Akun_Asal).trim() : (asalRef ? asalRef.ID_Akun : '');
        const finalTujuan = p.ID_Akun_Tujuan ? String(p.ID_Akun_Tujuan).trim() : (tujuanRef ? tujuanRef.ID_Akun : '');
        if (finalAsal && finalTujuan && finalAsal === finalTujuan) {
          return fail('VALIDATION', 'Akun asal dan akun tujuan transfer tidak boleh sama.');
        }
        const asalAcc = getAcc(finalAsal);
        const tujuanAcc = getAcc(finalTujuan);
        if (!asalAcc || !tujuanAcc) return fail('NOT_FOUND', 'Akun transfer tidak valid.');
        pair.forEach(function (tx) {
          const isExp = String(tx.Tipe).toUpperCase() === 'EXPENSE';
          tx.Tanggal = tanggal;
          tx.Nominal = nominal;
          tx.No_Ref = noRef;
          tx.ID_Akun = isExp ? finalAsal : finalTujuan;
          if (p.Catatan !== undefined || p.ID_Akun_Asal || p.ID_Akun_Tujuan) {
            const rawNote = p.Catatan !== undefined ? stripTransferPrefixDemo(p.Catatan) : stripTransferPrefixDemo(tx.Catatan);
            tx.Catatan = isExp
              ? (rawNote ? ('To ' + tujuanAcc.Nama_Akun + ' - ' + rawNote) : ('To ' + tujuanAcc.Nama_Akun))
              : (rawNote ? ('From ' + asalAcc.Nama_Akun + ' - ' + rawNote) : ('From ' + asalAcc.Nama_Akun));
          }
          tx.Updated_At = nowTs;
        });
        return finish('Pasangan transfer diperbarui (Demo).', { transactions: pair });
      }

      const tipe = p.Tipe ? (String(p.Tipe).toLowerCase() === 'income' ? 'Income' : 'Expense') : target.Tipe;
      const kat = p.Kategori !== undefined ? String(p.Kategori).trim() : target.Kategori;
      const akun = p.ID_Akun !== undefined ? getAcc(p.ID_Akun) : getAcc(target.ID_Akun);
      if (!akun) return fail('NOT_FOUND', 'Akun tidak ditemukan.');
      target.Tanggal = tanggal;
      target.Tipe = tipe;
      target.Kategori = kat;
      target.ID_Akun = akun.ID_Akun;
      target.Nominal = nominal;
      target.No_Ref = noRef;
      if (p.Catatan !== undefined) target.Catatan = String(p.Catatan).trim();
      target.Updated_At = nowTs;
      return finish('Transaksi diperbarui (Demo).', { transactions: [target] });
    }

    if (act === 'DELETE_TX') {
      const target = (st.log_transaksi_all || []).find(function (t) {
        return FF.isActiveRecord(t) && String(t.ID_Transaksi) === String(p.ID_Transaksi || '');
      });
      if (!target) return fail('NOT_FOUND', 'Transaksi tidak ditemukan.');
      const deletedIds = [];
      if (target.Transfer_Group_ID) {
        (st.log_transaksi_all || []).forEach(function (t) {
          if (FF.isActiveRecord(t) && t.Transfer_Group_ID === target.Transfer_Group_ID) {
            t.Status = 'DELETED';
            t.Updated_At = nowTs;
            deletedIds.push(t.ID_Transaksi);
          }
        });
      } else {
        target.Status = 'DELETED';
        target.Updated_At = nowTs;
        deletedIds.push(target.ID_Transaksi);
      }
      return finish(deletedIds.length > 1 ? 'Pasangan transfer dihapus (Demo).' : 'Transaksi dihapus (Demo).', { deleted_ids: deletedIds });
    }

    if (act === 'CREATE_ACCOUNT') {
      const nama = String(p.Nama_Akun || '').trim();
      const tipe = String(p.Tipe || 'Bank').trim();
      if (!nama) return fail('VALIDATION', 'Nama_Akun wajib diisi.');
      const acc = { ID_Akun: genDemoId('ACC'), Nama_Akun: nama, Tipe: tipe, Saldo_Awal: Math.round(FF.safeNum(p.Saldo_Awal, 0)), Status: 'ACTIVE', Saldo_Saat_Ini: 0, Porsi_Pct: 0 };
      st.master_akun.push(acc);
      return finish('Akun berhasil dibuat (Demo).', acc);
    }

    if (act === 'UPDATE_ACCOUNT') {
      const acc = getAcc(p.ID_Akun);
      if (!acc) return fail('NOT_FOUND', 'Akun tidak ditemukan.');
      if (p.Nama_Akun !== undefined && String(p.Nama_Akun).trim()) acc.Nama_Akun = String(p.Nama_Akun).trim();
      if (p.Tipe !== undefined && String(p.Tipe).trim()) acc.Tipe = String(p.Tipe).trim();
      if (p.Saldo_Awal !== undefined && p.Saldo_Awal !== '') acc.Saldo_Awal = Math.round(FF.safeNum(p.Saldo_Awal, 0));
      return finish('Akun diperbarui (Demo).', acc);
    }

    if (act === 'ADJUST_SALDO') {
      const acc = getAcc(p.ID_Akun);
      if (!acc) return fail('NOT_FOUND', 'Akun tidak ditemukan.');
      const delta = Math.round(FF.safeNum(p.Nominal_Delta, 0));
      if (!delta) return fail('VALIDATION', 'Nominal_Delta tidak boleh 0.');
      const mode = String(p.Mode || 'TX').toUpperCase();
      if (mode === 'SALDO_AWAL') {
        acc.Saldo_Awal = Math.round(FF.safeNum(acc.Saldo_Awal, 0)) + delta;
        return finish('Saldo Awal disesuaikan (Demo).', { mode: 'SALDO_AWAL', account: acc });
      }
      const row = {
        ID_Transaksi: genDemoId('TX'), Tanggal: String(p.Tanggal || FF.todayWita()).slice(0, 10),
        Tipe: delta > 0 ? 'Income' : 'Expense', Kategori: 'Penyesuaian Saldo', ID_Akun: acc.ID_Akun,
        Catatan: String(p.Catatan || 'Penyesuaian Saldo').trim(), Nominal: Math.abs(delta),
        Transfer_Group_ID: '', ID_Batch: idBatch, No_Ref: String(p.No_Ref || '').trim(), Status: 'ACTIVE', Updated_At: nowTs
      };
      st.log_transaksi_all.push(row);
      return finish('Penyesuaian saldo dicatat (Demo).', { mode: 'TX', account: acc, transactions: [row] });
    }

    if (act === 'DELETE_ACCOUNT') {
      const acc = getAcc(p.ID_Akun);
      if (!acc) return fail('NOT_FOUND', 'Akun tidak ditemukan.');
      const used = (st.log_transaksi_all || []).filter(function (t) {
        return FF.isActiveRecord(t) && String(t.ID_Akun) === String(acc.ID_Akun);
      }).length;
      if (used > 0) return fail('VALIDATION', 'Akun "' + acc.Nama_Akun + '" masih dipakai oleh ' + used + ' transaksi aktif.');
      acc.Status = 'DELETED';
      return finish('Akun dihapus (Demo).', { ID_Akun: acc.ID_Akun });
    }

    if (act === 'CREATE_GOAL') {
      const nama = String(p.Nama_Goal || '').trim();
      const targetNom = Math.round(FF.safeNum(p.Nominal_Target, 0));
      if (!nama || !(targetNom > 0)) return fail('VALIDATION', 'Nama goal & target > 0 wajib diisi.');
      const g = {
        ID_Goal: genDemoId('GOL'), Nama_Goal: nama, Nominal_Target: targetNom,
        Tenggat_Bulan_Tahun: String(p.Tenggat_Bulan_Tahun || '').trim(),
        ID_Akun_Terkait: String(p.ID_Akun_Terkait || '').trim(), Status: 'ACTIVE', Nominal_Terkumpul: 0, Progres_Pct: 0
      };
      st.goals_tabungan.push(g);
      const awal = Math.round(FF.safeNum(p.Nominal_Awal, 0));
      if (awal > 0) {
        st.log_mutasi_goal.push({
          ID_Mutasi: genDemoId('MGL'), ID_Goal: g.ID_Goal, Arah: 'ADD', Nominal: awal,
          Tanggal: FF.todayWita(), Ikut_Mutasi_Akun: 'NO', ID_Transaksi_Terkait: '',
          Catatan: 'Saldo awal target', Status: 'ACTIVE', ID_Batch: idBatch ? idBatch + '_INIT' : ''
        });
      }
      return finish('Target tabungan dibuat (Demo).', g);
    }

    if (act === 'UPDATE_GOAL') {
      const g = (st.goals_tabungan || []).find(function (x) { return FF.isActiveRecord(x) && String(x.ID_Goal) === String(p.ID_Goal || ''); });
      if (!g) return fail('NOT_FOUND', 'Target tidak ditemukan.');
      if (p.Nama_Goal !== undefined) g.Nama_Goal = String(p.Nama_Goal).trim();
      if (p.Nominal_Target !== undefined) g.Nominal_Target = Math.round(FF.safeNum(p.Nominal_Target, g.Nominal_Target));
      if (p.Tenggat_Bulan_Tahun !== undefined) g.Tenggat_Bulan_Tahun = String(p.Tenggat_Bulan_Tahun).trim();
      if (p.ID_Akun_Terkait !== undefined) g.ID_Akun_Terkait = String(p.ID_Akun_Terkait).trim();
      return finish('Target diperbarui (Demo).', g);
    }

    if (act === 'ADJUST_GOAL') {
      const g = (st.goals_tabungan || []).find(function (x) { return FF.isActiveRecord(x) && String(x.ID_Goal) === String(p.ID_Goal || ''); });
      if (!g) return fail('NOT_FOUND', 'Target tidak ditemukan.');
      const arah = String(p.Arah || 'ADD').toUpperCase() === 'WITHDRAW' ? 'WITHDRAW' : 'ADD';
      const nom = Math.round(FF.safeNum(p.Nominal, 0));
      if (!(nom > 0)) return fail('VALIDATION', 'Nominal harus > 0.');
      if (arah === 'WITHDRAW' && nom > FF.safeNum(g.Nominal_Terkumpul, 0)) {
        return fail('VALIDATION', 'Nominal tarik melebihi dana terkumpul.');
      }
      let linkedTxId = '';
      const ikut = String(p.Ikut_Mutasi_Akun || 'NO').toUpperCase() === 'YES';
      if (ikut) {
        const acc = getAcc(p.ID_Akun || g.ID_Akun_Terkait);
        if (!acc) return fail('VALIDATION', 'Pilih akun untuk mutasi saldo.');
        const row = {
          ID_Transaksi: genDemoId('TX'), Tanggal: String(p.Tanggal || FF.todayWita()).slice(0, 10),
          Tipe: arah === 'ADD' ? 'Expense' : 'Income', Kategori: 'Transfer', ID_Akun: acc.ID_Akun,
          Catatan: '[' + g.Nama_Goal + '] ' + String(p.Catatan || ''), Nominal: nom,
          Transfer_Group_ID: '', ID_Batch: idBatch ? idBatch + '_TX' : '', No_Ref: String(p.No_Ref || '').trim(),
          Status: 'ACTIVE', Updated_At: nowTs
        };
        st.log_transaksi_all.push(row);
        linkedTxId = row.ID_Transaksi;
      }
      const m = {
        ID_Mutasi: genDemoId('MGL'), ID_Goal: g.ID_Goal, Arah: arah, Nominal: nom,
        Tanggal: String(p.Tanggal || FF.todayWita()).slice(0, 10), Ikut_Mutasi_Akun: ikut ? 'YES' : 'NO',
        ID_Transaksi_Terkait: linkedTxId, Catatan: String(p.Catatan || '').trim(), Status: 'ACTIVE', ID_Batch: idBatch
      };
      st.log_mutasi_goal.push(m);
      return finish(arah === 'ADD' ? 'Dana target ditambah (Demo).' : 'Dana target ditarik (Demo).', { mutasi: m, goal: g });
    }

    if (act === 'DELETE_GOAL') {
      const g = (st.goals_tabungan || []).find(function (x) { return FF.isActiveRecord(x) && String(x.ID_Goal) === String(p.ID_Goal || ''); });
      if (!g) return fail('NOT_FOUND', 'Target tidak ditemukan.');
      g.Status = 'DELETED';
      return finish('Target dihapus (Demo).', { ID_Goal: g.ID_Goal });
    }

    if (act === 'CREATE_BILL') {
      const b = {
        ID_Tagihan: genDemoId('BIL'), Nama_Tagihan: String(p.Nama_Tagihan || '').trim(),
        Jenis: String(p.Jenis || 'Rutin'), Nominal: Math.round(FF.safeNum(p.Nominal, 0)),
        Tgl_Jatuh_Tempo: String(p.Tgl_Jatuh_Tempo || FF.todayWita()).slice(0, 10),
        Frekuensi: String(p.Frekuensi || 'Monthly'), Status_Bayar: 'Pending',
        ID_Akun_Default: String(p.ID_Akun_Default || '').trim(), Periode_Terakhir_Bayar: '',
        Status: 'ACTIVE', ID_Transaksi_Terakhir: '', Sisa_Hari: 0
      };
      st.tagihan_rutin.push(b);
      return finish('Tagihan ditambahkan (Demo).', b);
    }

    if (act === 'UPDATE_BILL') {
      const b = (st.tagihan_rutin || []).find(function (x) { return FF.isActiveRecord(x) && String(x.ID_Tagihan) === String(p.ID_Tagihan || ''); });
      if (!b) return fail('NOT_FOUND', 'Tagihan tidak ditemukan.');
      ['Nama_Tagihan', 'Jenis', 'Tgl_Jatuh_Tempo', 'Frekuensi', 'ID_Akun_Default'].forEach(function (k) {
        if (p[k] !== undefined) b[k] = String(p[k]).trim();
      });
      if (p.Nominal !== undefined && p.Nominal !== '') b.Nominal = Math.round(FF.safeNum(p.Nominal, b.Nominal));
      return finish('Tagihan diperbarui (Demo).', b);
    }

    if (act === 'PAY_BILL') {
      const b = (st.tagihan_rutin || []).find(function (x) { return FF.isActiveRecord(x) && String(x.ID_Tagihan) === String(p.ID_Tagihan || ''); });
      if (!b) return fail('NOT_FOUND', 'Tagihan tidak ditemukan.');
      const tgl = String(p.Tanggal || FF.todayWita()).slice(0, 10);
      const nom = Math.round(FF.safeNum(p.Nominal, b.Nominal));
      const akun = getAcc(p.ID_Akun || b.ID_Akun_Default);
      if (!akun) return fail('VALIDATION', 'Akun pembayar wajib dipilih.');
      let lastTxId = '';
      if (b.Jenis === 'CC_PayLater') {
        const ccAccs = (st.master_akun || []).filter(function (a) { return FF.isActiveRecord(a) && a.Tipe === 'Kartu Kredit'; });
        const tujuan = getAcc(p.ID_Akun_Tujuan || (ccAccs.length === 1 ? ccAccs[0].ID_Akun : ''));
        if (!tujuan) return fail('VALIDATION', 'Akun Kartu Kredit tujuan wajib dipilih.');
        const trf = FF.state._demoMutator('CREATE_TX', {
          is_transfer: true, Tanggal: tgl, ID_Akun_Asal: akun.ID_Akun, ID_Akun_Tujuan: tujuan.ID_Akun,
          Nominal: nom, Catatan: String(p.Catatan || ''), No_Ref: String(p.No_Ref || ''), confirm_warning: true,
          id_batch: idBatch ? idBatch + '_TX' : ''
        });
        if (trf.status !== 'ok') return trf;
        lastTxId = (trf.data.transactions && trf.data.transactions[0]) ? trf.data.transactions[0].ID_Transaksi : '';
      } else {
        const row = {
          ID_Transaksi: genDemoId('TX'), Tanggal: tgl, Tipe: 'Expense', Kategori: 'Kebutuhan Rumah Tangga',
          ID_Akun: akun.ID_Akun, Catatan: String(p.Catatan || ('Bayar Tagihan: ' + b.Nama_Tagihan)).trim(),
          Nominal: nom, Transfer_Group_ID: '', ID_Batch: idBatch ? idBatch + '_TX' : '',
          No_Ref: String(p.No_Ref || '').trim(), Status: 'ACTIVE', Updated_At: nowTs
        };
        st.log_transaksi_all.push(row);
        lastTxId = row.ID_Transaksi;
      }
      b.Status_Bayar = 'Paid';
      b.Periode_Terakhir_Bayar = tgl.slice(0, 7);
      b.ID_Transaksi_Terakhir = lastTxId;
      return finish('Tagihan "' + b.Nama_Tagihan + '" dibayar (Demo).', { bill: b });
    }

    if (act === 'UNPAY_BILL') {
      const b = (st.tagihan_rutin || []).find(function (x) { return FF.isActiveRecord(x) && String(x.ID_Tagihan) === String(p.ID_Tagihan || ''); });
      if (!b) return fail('NOT_FOUND', 'Tagihan tidak ditemukan.');
      if (b.ID_Transaksi_Terakhir) {
        FF.state._demoMutator('DELETE_TX', { ID_Transaksi: b.ID_Transaksi_Terakhir });
      }
      b.Status_Bayar = 'Pending';
      b.Periode_Terakhir_Bayar = '';
      b.ID_Transaksi_Terakhir = '';
      return finish('Status tagihan dikembalikan ke Pending (Demo).', { bill: b });
    }

    if (act === 'DELETE_BILL') {
      const b = (st.tagihan_rutin || []).find(function (x) { return FF.isActiveRecord(x) && String(x.ID_Tagihan) === String(p.ID_Tagihan || ''); });
      if (!b) return fail('NOT_FOUND', 'Tagihan tidak ditemukan.');
      b.Status = 'DELETED';
      return finish('Tagihan dihapus (Demo).', { ID_Tagihan: b.ID_Tagihan });
    }

    if (act === 'CREATE_INVEST' || act === 'CREATE_ASSET' || (act === 'SAVE_ASSET' && !p.ID_Aset)) {
      const jenis = String(p.Jenis || 'Lainnya');
      const unit = FF.safeNum(p.Unit, 0);
      const hBeli = FF.safeNum(p.Harga_Beli_Rata, 0);
      const hSk = FF.safeNum(p.Harga_Sekarang, 0);
      const ast = {
        ID_Aset: genDemoId('AST'),
        Nama_Aset: String(p.Nama_Aset || '').trim(),
        Jenis: jenis,
        Kelas_Aset: String(p.Kelas_Aset || '').trim() || (jenis === 'Emas' ? 'Emas/LM' : (jenis === 'Reksadana' ? 'RDPU' : (jenis === 'Obligasi' ? 'SBN/Obligasi' : jenis))),
        Platform: String(p.Platform || '').trim(),
        Tipe_Cashflow: String(p.Tipe_Cashflow || '').trim() || (jenis === 'Emas' || jenis === 'Kripto' ? 'Non-Yield' : (jenis === 'Reksadana' ? 'Akumulasi NAB' : 'Yield Tunai')),
        Unit: unit,
        Harga_Beli_Rata: hBeli,
        Harga_Sekarang: hSk,
        Est_Yield_Bln_Net: Math.max(0, Math.round(FF.safeNum(p.Est_Yield_Bln_Net, 0))),
        Likuiditas: String(p.Likuiditas || 'Menengah').trim(),
        Tgl_Update: String(p.Tgl_Update || FF.todayWita()).trim(),
        Status: String(p.Status || 'ACTIVE').trim().toUpperCase(),
        Nilai_Saat_Ini: unit * hSk,
        Modal_Beli: unit * hBeli,
        Gain_Loss: (unit * hSk) - (unit * hBeli),
        Gain_Loss_Pct: (unit * hBeli) > 0 ? Number((((unit * hSk) - (unit * hBeli)) / (unit * hBeli) * 100).toFixed(1)) : 0
      };
      st.portofolio_investasi.push(ast);
      return finish('Aset investasi ditambahkan (Demo).', ast);
    }

    if (act === 'UPDATE_INVEST' || act === 'UPDATE_ASSET' || (act === 'SAVE_ASSET' && p.ID_Aset)) {
      const ast = (st.portofolio_investasi || []).find(function (x) { return String(x.Status || '').toUpperCase() !== 'DELETED' && String(x.ID_Aset) === String(p.ID_Aset || ''); });
      if (!ast) return fail('NOT_FOUND', 'Aset tidak ditemukan.');
      if (p.Nama_Aset !== undefined) ast.Nama_Aset = String(p.Nama_Aset).trim();
      if (p.Jenis !== undefined) ast.Jenis = String(p.Jenis).trim();
      if (p.Kelas_Aset !== undefined) ast.Kelas_Aset = String(p.Kelas_Aset).trim();
      if (p.Platform !== undefined) ast.Platform = String(p.Platform).trim();
      if (p.Tipe_Cashflow !== undefined) ast.Tipe_Cashflow = String(p.Tipe_Cashflow).trim();
      if (p.Likuiditas !== undefined) ast.Likuiditas = String(p.Likuiditas).trim();
      if (p.Unit !== undefined && p.Unit !== '') ast.Unit = FF.safeNum(p.Unit, ast.Unit);
      if (p.Harga_Beli_Rata !== undefined && p.Harga_Beli_Rata !== '') ast.Harga_Beli_Rata = FF.safeNum(p.Harga_Beli_Rata, ast.Harga_Beli_Rata);
      if (p.Harga_Sekarang !== undefined && p.Harga_Sekarang !== '') ast.Harga_Sekarang = FF.safeNum(p.Harga_Sekarang, ast.Harga_Sekarang);
      if (p.Est_Yield_Bln_Net !== undefined && p.Est_Yield_Bln_Net !== '') ast.Est_Yield_Bln_Net = Math.max(0, Math.round(FF.safeNum(p.Est_Yield_Bln_Net, 0)));
      if (p.Status !== undefined) ast.Status = String(p.Status).trim().toUpperCase();
      ast.Tgl_Update = String(p.Tgl_Update || FF.todayWita()).trim();
      return finish('Aset diperbarui (Demo).', ast);
    }

    if (act === 'UPDATE_INVEST_PRICE' || act === 'QUICK_UPDATE_ASSET_PRICE') {
      const ast = (st.portofolio_investasi || []).find(function (x) { return String(x.Status || '').toUpperCase() !== 'DELETED' && String(x.ID_Aset) === String(p.ID_Aset || ''); });
      if (!ast) return fail('NOT_FOUND', 'Aset tidak ditemukan.');
      ast.Harga_Sekarang = FF.safeNum(p.Harga_Sekarang, ast.Harga_Sekarang);
      if (p.Unit !== undefined && p.Unit !== '') ast.Unit = FF.safeNum(p.Unit, ast.Unit);
      if (p.Est_Yield_Bln_Net !== undefined && p.Est_Yield_Bln_Net !== '') ast.Est_Yield_Bln_Net = Math.max(0, Math.round(FF.safeNum(p.Est_Yield_Bln_Net, 0)));
      ast.Tgl_Update = String(p.Tgl_Update || FF.todayWita()).trim();
      return finish('Harga & data aset diperbarui (Demo).', ast);
    }

    if (act === 'DELETE_INVEST' || act === 'DELETE_ASSET') {
      const ast = (st.portofolio_investasi || []).find(function (x) { return String(x.Status || '').toUpperCase() !== 'DELETED' && String(x.ID_Aset) === String(p.ID_Aset || ''); });
      if (!ast) return fail('NOT_FOUND', 'Aset tidak ditemukan.');
      ast.Status = 'DELETED';
      return finish('Aset dihapus (Demo).', { ID_Aset: ast.ID_Aset });
    }

    if (act === 'SAVE_LIABILITY') {
      if (!Array.isArray(st.liabilitas)) st.liabilitas = [];
      let row = p.ID_Liabilitas
        ? st.liabilitas.find(function (x) { return String(x.ID_Liabilitas) === String(p.ID_Liabilitas) && String(x.Status || '').toUpperCase() !== 'DELETED'; })
        : null;
      const pokokAwal = Math.max(0, Math.round(FF.safeNum(p.Pokok_Awal, row ? row.Pokok_Awal : 0)));
      const sisaPokok = Math.max(0, Math.round(FF.safeNum(p.Sisa_Pokok, row ? row.Sisa_Pokok : pokokAwal)));
      const status = sisaPokok <= 0 ? 'LUNAS' : String(p.Status || (row ? row.Status : 'ACTIVE')).toUpperCase();
      if (row) {
        row.Nama = String(p.Nama !== undefined ? p.Nama : row.Nama).trim();
        row.Kategori = String(p.Kategori !== undefined ? p.Kategori : row.Kategori).trim();
        row.Pokok_Awal = pokokAwal;
        row.Sisa_Pokok = sisaPokok;
        row.Cicilan_Bulanan = Math.max(0, Math.round(FF.safeNum(p.Cicilan_Bulanan, row.Cicilan_Bulanan)));
        row.Bunga_Pct_Thn = Math.max(0, FF.safeNum(p.Bunga_Pct_Thn, row.Bunga_Pct_Thn));
        row.Tenor_Sisa_Bln = Math.max(0, Math.round(FF.safeNum(p.Tenor_Sisa_Bln, row.Tenor_Sisa_Bln)));
        row.Tgl_Jatuh_Tempo = String(p.Tgl_Jatuh_Tempo !== undefined ? p.Tgl_Jatuh_Tempo : row.Tgl_Jatuh_Tempo).trim();
        row.Status = status;
        row.Updated_At = FF.nowTimestampWita ? FF.nowTimestampWita() : FF.todayWita();
        return finish('Liabilitas diperbarui (Demo).', row);
      }
      row = {
        ID_Liabilitas: genDemoId('LIA'),
        Nama: String(p.Nama || '').trim(),
        Kategori: String(p.Kategori || 'Lainnya').trim(),
        Pokok_Awal: pokokAwal,
        Sisa_Pokok: sisaPokok,
        Cicilan_Bulanan: Math.max(0, Math.round(FF.safeNum(p.Cicilan_Bulanan, 0))),
        Bunga_Pct_Thn: Math.max(0, FF.safeNum(p.Bunga_Pct_Thn, 0)),
        Tenor_Sisa_Bln: Math.max(0, Math.round(FF.safeNum(p.Tenor_Sisa_Bln, 0))),
        Tgl_Jatuh_Tempo: String(p.Tgl_Jatuh_Tempo || '15').trim(),
        ID_Tagihan_Rutin: String(p.ID_Tagihan_Rutin || '').trim(),
        Status: status,
        Updated_At: FF.todayWita()
      };
      st.liabilitas.push(row);
      return finish('Liabilitas ditambahkan (Demo).', row);
    }

    if (act === 'DELETE_LIABILITY') {
      const row = (st.liabilitas || []).find(function (x) { return String(x.ID_Liabilitas) === String(p.ID_Liabilitas || ''); });
      if (!row) return fail('NOT_FOUND', 'Liabilitas tidak ditemukan.');
      row.Status = 'DELETED';
      return finish('Liabilitas dihapus (Demo).', { ID_Liabilitas: row.ID_Liabilitas });
    }

    if (act === 'SAVE_SNAPSHOT') {
      if (!Array.isArray(st.snapshots)) st.snapshots = [];
      const sum = typeof FF.computeBalanceSheetSummary === 'function' ? FF.computeBalanceSheetSummary() : null;
      if (!sum) return fail('VALIDATION', 'Ringkasan neraca belum tersedia.');
      const periode = String(p.Periode || sum.Periode || FF.todayWita().slice(0, 7)).trim();
      const snap = {
        Periode: periode,
        Tgl_Rekam: FF.todayWita(),
        Kas_Cair: sum.Kas_Cair,
        Invest_Yield: sum.Invest_Yield,
        Invest_NonYield: sum.Invest_NonYield,
        Liab_CC: sum.Liab_CC,
        Liab_Cicilan: sum.Liab_Cicilan,
        Total_Aset: sum.Total_Aset,
        Total_Liabilitas: sum.Total_Liabilitas,
        Net_Worth: sum.Net_Worth,
        Income_Aktif: sum.Income_Aktif,
        Income_Pasif: sum.Income_Pasif,
        Expense_Rutin: sum.Expense_Total,
        DTA_Pct: sum.DTA_Pct,
        FF_Ratio_Pct: sum.FF_Ratio_Pct
      };
      const idx = st.snapshots.findIndex(function (x) { return String(x.Periode) === periode; });
      if (idx >= 0) st.snapshots[idx] = snap;
      else st.snapshots.push(snap);
      st.snapshots.sort(function (a, b) { return a.Periode < b.Periode ? -1 : (a.Periode > b.Periode ? 1 : 0); });
      return finish(idx >= 0 ? 'Snapshot ' + periode + ' diperbarui (Demo).' : 'Snapshot ' + periode + ' disimpan (Demo).', { snapshot: snap, upserted: idx >= 0 });
    }

    if (act === 'UPSERT_BUDGET') {
      const bln = String(p.Bulan_YYYY_MM || '').trim();
      const kat = String(p.Nama_Kategori || '').trim();
      const batas = Math.round(FF.safeNum(p.Batas_Budget, 0));
      let row = (st.budgeting_bulanan || []).find(function (x) {
        return FF.isActiveRecord(x) && (
          (p.ID_Budget && String(x.ID_Budget) === String(p.ID_Budget)) ||
          (x.Bulan_YYYY_MM === bln && String(x.Nama_Kategori).toLowerCase() === kat.toLowerCase())
        );
      });
      if (row) {
        row.Bulan_YYYY_MM = bln;
        row.Nama_Kategori = kat;
        row.Batas_Budget = batas;
        return finish('Budget diperbarui (Demo).', row);
      }
      row = { ID_Budget: genDemoId('BDG'), Bulan_YYYY_MM: bln, Nama_Kategori: kat, Batas_Budget: batas, Status: 'ACTIVE', Realisasi: 0, Sisa: batas, Persen_Pakai: 0 };
      st.budgeting_bulanan.push(row);
      return finish('Budget ditambahkan (Demo).', row);
    }

    if (act === 'COPY_BUDGET_PREV') {
      const asal = String(p.Bulan_Asal || '').trim();
      const tujuan = String(p.Bulan_Tujuan || '').trim();
      const sources = (st.budgeting_bulanan || []).filter(function (x) { return FF.isActiveRecord(x) && x.Bulan_YYYY_MM === asal; });
      if (!sources.length) return fail('NOT_FOUND', 'Tidak ada anggaran aktif pada ' + asal + '.');
      sources.forEach(function (src) {
        const existing = (st.budgeting_bulanan || []).find(function (x) {
          return FF.isActiveRecord(x) && x.Bulan_YYYY_MM === tujuan && String(x.Nama_Kategori).toLowerCase() === String(src.Nama_Kategori).toLowerCase();
        });
        if (existing) existing.Batas_Budget = src.Batas_Budget;
        else st.budgeting_bulanan.push({
          ID_Budget: genDemoId('BDG'), Bulan_YYYY_MM: tujuan, Nama_Kategori: src.Nama_Kategori,
          Batas_Budget: src.Batas_Budget, Status: 'ACTIVE', Realisasi: 0, Sisa: src.Batas_Budget, Persen_Pakai: 0
        });
      });
      return finish('Budget ' + asal + ' disalin ke ' + tujuan + ' (Demo).', { Bulan_Asal: asal, Bulan_Tujuan: tujuan });
    }

    if (act === 'DELETE_BUDGET') {
      const row = (st.budgeting_bulanan || []).find(function (x) { return FF.isActiveRecord(x) && String(x.ID_Budget) === String(p.ID_Budget || ''); });
      if (!row) return fail('NOT_FOUND', 'Budget tidak ditemukan.');
      row.Status = 'DELETED';
      return finish('Budget dihapus (Demo).', { ID_Budget: row.ID_Budget });
    }

    if (act === 'SAVE_SETTINGS' || act === 'UPDATE_SETTINGS' || act === 'UPDATE_SETTING') {
      const reserved = { action: true, id_batch: true, confirm_warning: true };
      const applyPair = function (k, v) {
        const cleanK = String(k || '').trim();
        if (!cleanK || reserved[cleanK] || SENSITIVE_KEY_RE.test(cleanK)) return;
        if (!Array.isArray(st.pengaturan_app)) st.pengaturan_app = [];
        const existing = st.pengaturan_app.find(function (r) { return String(r.Key || '').toLowerCase() === cleanK.toLowerCase(); });
        if (existing) existing.Value = String(v === undefined || v === null ? '' : v);
        else st.pengaturan_app.push({ Key: cleanK, Value: String(v === undefined || v === null ? '' : v), Keterangan: '' });
      };
      if (p.Key !== undefined) applyPair(p.Key, p.Value);
      else Object.keys(p).forEach(function (k) { applyPair(k, p[k]); });
      return finish('Pengaturan disimpan (Demo).', { pengaturan_app: st.pengaturan_app });
    }

    return fail('VALIDATION', 'Aksi demo tidak dikenali: ' + act);
  };

  /* =========================================================================
   * 9. HELPER KANONIS NERACA & PORTOFOLIO V2.0 (ANTI-DOUBLE-COUNT)
   * ========================================================================= */
  FF.isAssetActive = function (item) {
    if (!item) return false;
    const s = String(item.Status || 'ACTIVE').trim().toUpperCase();
    return s === 'ACTIVE' || s === 'AKTIF';
  };

  FF.inferAssetCashflow = function (jenis, kelas) {
    const j = String(jenis || '').toLowerCase();
    const k = String(kelas || '').toLowerCase();
    if (j.indexOf('emas') !== -1 || k.indexOf('emas') !== -1 || j.indexOf('kripto') !== -1 || k.indexOf('kripto') !== -1) {
      return 'Non-Yield';
    }
    if (j.indexOf('reksadana') !== -1 || k.indexOf('rdpu') !== -1) {
      return 'Akumulasi NAB';
    }
    if (j.indexOf('obligasi') !== -1 || k.indexOf('sbn') !== -1 || j.indexOf('deposito') !== -1 || k.indexOf('deposito') !== -1 || j.indexOf('saham') !== -1) {
      return 'Yield Tunai';
    }
    return 'Non-Yield';
  };

  FF.getSettingValue = function (key, fallback) {
    const list = FF.state.pengaturan_app;
    const target = String(key || '').toLowerCase();
    if (Array.isArray(list)) {
      const hit = list.find(function (r) { return r && String(r.Key || '').trim().toLowerCase() === target; });
      if (hit && hit.Value !== undefined && hit.Value !== null && String(hit.Value).trim() !== '') {
        return String(hit.Value).trim();
      }
    } else if (list && typeof list === 'object') {
      for (const k of Object.keys(list)) {
        if (k.toLowerCase() === target && list[k] !== undefined && list[k] !== null && String(list[k]).trim() !== '') {
          return String(list[k]).trim();
        }
      }
    }
    return fallback;
  };

  /**
   * Menghitung ringkasan Neraca & Arus Kas kanonis (Demo Mode & Live Mode).
   * DILARANG menjumlahkan Tagihan_Rutin (Pending) ke Total_Liabilitas.
   */
  FF.computeBalanceSheetSummary = function (overrideOpts) {
    const st = FF.state || {};
    const isDemo = st.mode === 'demo' && !(overrideOpts && overrideOpts.forceLive);
    const demoBs = (FF.DEMO_SEED && FF.DEMO_SEED.demo_balance_sheet) || {};

    // 1. Kas Cair & CC
    let kasCair = 0;
    let liabCc = 0;
    if (overrideOpts && typeof overrideOpts.kas_cair === 'number') {
      kasCair = overrideOpts.kas_cair;
      liabCc = Math.max(0, FF.safeNum(overrideOpts.liab_cc, 0));
    } else if (isDemo) {
      kasCair = FF.safeNum(demoBs.kas_cair, 15000000);
      liabCc = Math.max(0, FF.safeNum(demoBs.cc_used, 2000000));
    } else {
      (st.master_akun || []).forEach(function (a) {
        if (!FF.isActiveRecord(a)) return;
        const saldo = FF.safeNum(a.Saldo_Saat_Ini, 0);
        if (String(a.Tipe || '').trim() === 'Kartu Kredit') {
          if (saldo < 0) liabCc += Math.abs(saldo);
        } else {
          kasCair += saldo;
        }
      });
    }

    // 2. Portofolio Investasi (Yield vs Non-Yield)
    let investYield = 0;
    let investNonYield = 0;
    let totalModal = 0;
    let totalYieldBln = 0;
    const assets = (overrideOpts && Array.isArray(overrideOpts.assets)) ? overrideOpts.assets : (st.portofolio_investasi || []);
    assets.forEach(function (p) {
      if (!FF.isAssetActive(p)) return;
      const unit = FF.safeNum(p.Unit, 0);
      const hBeli = FF.safeNum(p.Harga_Beli_Rata, 0);
      const hSk = FF.safeNum(p.Harga_Sekarang, 0);
      const nilai = (unit > 0 && hSk >= 0) ? (unit * hSk) : FF.safeNum(p.Nilai_Saat_Ini, 0);
      const modal = (unit > 0 && hBeli >= 0) ? (unit * hBeli) : FF.safeNum(p.Modal_Beli, 0);
      const cf = String(p.Tipe_Cashflow || '').trim() || FF.inferAssetCashflow(p.Jenis, p.Kelas_Aset);
      if (cf === 'Non-Yield') {
        investNonYield += nilai;
      } else {
        investYield += nilai;
      }
      totalModal += modal;
      totalYieldBln += Math.max(0, FF.safeNum(p.Est_Yield_Bln_Net, 0));
    });

    // 3. Liabilitas (Cicilan / Utang aktif di Daftar_Liabilitas)
    let liabCicilan = 0;
    let totalCicilanBln = 0;
    const liabs = (overrideOpts && Array.isArray(overrideOpts.liabilitas)) ? overrideOpts.liabilitas : (st.liabilitas || []);
    liabs.forEach(function (l) {
      if (!l || String(l.Status || '').trim().toUpperCase() !== 'ACTIVE') return;
      liabCicilan += Math.max(0, FF.safeNum(l.Sisa_Pokok, 0));
      totalCicilanBln += Math.max(0, FF.safeNum(l.Cicilan_Bulanan, 0));
    });

    const totalAset = Math.round(kasCair + investYield + investNonYield);
    const totalLiabilitas = Math.round(liabCc + liabCicilan);
    const netWorth = Math.round(totalAset - totalLiabilitas);
    const totalInvest = Math.round(investYield + investNonYield);
    const totalGainLoss = Math.round(totalInvest - totalModal);
    const totalGainLossPct = totalModal > 0 ? Number(((totalGainLoss / totalModal) * 100).toFixed(1)) : 0;

    // 4. Cashflow & Rekonsiliasi (Income_Aktif + Income_Pasif === Expense_Total + Surplus)
    let incomeAktif = 0;
    let expenseRutin = 0;
    if (overrideOpts && typeof overrideOpts.income_aktif === 'number') {
      incomeAktif = overrideOpts.income_aktif;
      expenseRutin = FF.safeNum(overrideOpts.expense_total, 0);
    } else if (isDemo) {
      incomeAktif = FF.safeNum(demoBs.income_aktif, 17965500);
      expenseRutin = FF.safeNum(demoBs.expense_rutin_hidup, 16351961) + totalCicilanBln;
    } else {
      const kpi = st.dashboard_kpi || {};
      incomeAktif = FF.safeNum(kpi.pemasukan_bulan_ini, 0);
      expenseRutin = FF.safeNum(kpi.pengeluaran_bulan_ini, 0);
    }

    const incomePasif = Math.round(totalYieldBln);
    const totalIncome = Math.round(incomeAktif + incomePasif);
    const expenseTotal = Math.round(expenseRutin);
    const expenseRutinTanpaCicilan = Math.max(0, Math.round(expenseTotal - (isDemo ? totalCicilanBln : 0)));
    const surplus = Math.round(totalIncome - expenseTotal);
    const reconDiff = totalIncome - (expenseTotal + surplus);

    // 5. Rasio Kanonis (dengan zero-division guard)
    const dtaPct = totalAset > 0 ? Number(((totalLiabilitas / totalAset) * 100).toFixed(1)) : null;
    const dsrPct = incomeAktif > 0 ? Number(((totalCicilanBln / incomeAktif) * 100).toFixed(1)) : null;
    const runwayBln = expenseTotal > 0 ? Number((kasCair / expenseTotal).toFixed(2)) : null;
    const savingsRatePct = totalIncome > 0 ? Number(((surplus / totalIncome) * 100).toFixed(1)) : null;
    const ffRatioPct = expenseTotal > 0 ? Number(((incomePasif / expenseTotal) * 100).toFixed(2)) : 0;

    return {
      Periode: isDemo ? '2026-12' : (st.bulanAktif || FF.todayWita().slice(0, 7)),
      Kas_Cair: Math.round(kasCair),
      Invest_Yield: Math.round(investYield),
      Invest_NonYield: Math.round(investNonYield),
      Total_Invest: totalInvest,
      Total_Modal: Math.round(totalModal),
      Total_Gain_Loss: totalGainLoss,
      Total_Gain_Loss_Pct: totalGainLossPct,
      Liab_CC: Math.round(liabCc),
      Liab_Cicilan: Math.round(liabCicilan),
      Total_Aset: totalAset,
      Total_Liabilitas: totalLiabilitas,
      Net_Worth: netWorth,
      Total_Cicilan_Bulanan: Math.round(totalCicilanBln),
      Income_Aktif: Math.round(incomeAktif),
      Income_Pasif: incomePasif,
      Total_Income: totalIncome,
      Expense_Rutin_Hidup: expenseRutinTanpaCicilan,
      Expense_Total: expenseTotal,
      Surplus: surplus,
      Recon_Diff: reconDiff,
      DTA_Pct: dtaPct,
      DSR_Pct: dsrPct,
      Runway_Bln: runwayBln,
      Savings_Rate_Pct: savingsRatePct,
      FF_Ratio_Pct: ffRatioPct
    };
  };
})(window);
// === END OF js/core.js ===