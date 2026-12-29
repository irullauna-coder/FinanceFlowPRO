/**
 * =====================================================================
 * LAUNA FINANCE PRO (V2.0) - BACKEND API (Code.gs)
 * Kontrak Data v1.0 + Addendum QA v1.1 + Patch QA #1-#5 + Upgrade V2.0
 * Timezone: Asia/Makassar (WITA / UTC+8)
 * =====================================================================
 * Script Properties wajib:
 * - API_TOKEN       : Token autentikasi rahasia (tanpa hardcode)
 *
 * Script Properties opsional:
 * - SPREADSHEET_ID  : Diisi hanya jika script dipasang standalone
 * - GEMINI_API_KEY  : Diisi untuk mengaktifkan fitur Scan Struk (PARSE_RECEIPT)
 * - GEMINI_MODEL    : Opsional override nama model Gemini
 *
 * Fungsi Setup V2.0 (jalankan sekali dari editor Apps Script):
 * - setupV2Sheets()                 : Migrasi idempoten tab & kolom V2.0 (aman untuk live)
 * - installMonthlySnapshotTrigger() : Pasang trigger tanggal 1 jam 00:30 WITA tanpa duplikat
 * - autoSnapshotPreviousMonth()     : Handler trigger otomatis (merekam bulan sebelumnya)
 * - recordMonthlySnapshot(periode)  : Upsert snapshot neraca untuk periode YYYY-MM
 */

const APP_BRAND_NAME = 'Launa Finance Pro V2.0';
const TZ = 'Asia/Makassar';
const DATE_FMT = 'yyyy-MM-dd';
const TS_FMT = 'yyyy-MM-dd HH:mm:ss';
const TS_SHEET_FMT = 'yyyy-mm-dd hh:mm:ss';
const LOCK_WAIT_MS = 20000;
const BATCH_CACHE_TTL_SEC = 21600; // 6 jam

const KAT_TRANSFER = 'Transfer';
const KAT_ADJUSTMENT = 'Penyesuaian Saldo';

const SHEETS = {
  AKUN: { name: 'Master_Akun', inputCols: 5, totalCols: 7 },              // A:E input | F:G rumus
  KATEGORI: { name: 'Master_Kategori', inputCols: 6, totalCols: 6 },      // A:F input
  TX: { name: 'Log_Transaksi', inputCols: 12, totalCols: 12 },            // A:L input
  GOAL: { name: 'Goals_Tabungan', inputCols: 6, totalCols: 8 },           // A:F input | G:H rumus
  GOAL_LOG: { name: 'Log_Mutasi_Goal', inputCols: 10, totalCols: 10 },    // A:J input
  BILL: { name: 'Tagihan_Rutin', inputCols: 11, totalCols: 12 },          // A:K input | L rumus
  ASSET: { name: 'Portofolio_Investasi', inputCols: 7, totalCols: 17 },   // A:G input | H:K rumus | L:Q input V2
  LIAB: { name: 'Daftar_Liabilitas', inputCols: 12, totalCols: 12 },      // A:L input V2
  SNAP: { name: 'Snapshot_Neraca', inputCols: 15, totalCols: 15 },        // A:O input V2 (Periode PK upsert)
  BUDGET: { name: 'Budgeting_Bulanan', inputCols: 5, totalCols: 8 },      // A:E input | F:H rumus
  SETTINGS: { name: 'Pengaturan_App', inputCols: 3, totalCols: 3 },       // A:C input
  DASH: { name: 'Rekap_Dashboard' }                                       // dibaca dinamis per label/header
};

const ASSET_V2_HEADERS = [
  'Kelas_Aset',
  'Platform',
  'Tipe_Cashflow',
  'Est_Yield_Bln_Net',
  'Likuiditas',
  'Tgl_Update'
];

const LIAB_HEADERS = [
  'ID_Liabilitas',
  'Nama',
  'Kategori',
  'Pokok_Awal',
  'Sisa_Pokok',
  'Cicilan_Bulanan',
  'Bunga_Pct_Thn',
  'Tenor_Sisa_Bln',
  'Tgl_Jatuh_Tempo',
  'ID_Tagihan_Rutin',
  'Status',
  'Updated_At'
];

const SNAP_HEADERS = [
  'Periode',
  'Tgl_Rekam',
  'Kas_Cair',
  'Invest_Yield',
  'Invest_NonYield',
  'Liab_CC',
  'Liab_Cicilan',
  'Total_Aset',
  'Total_Liabilitas',
  'Net_Worth',
  'Income_Aktif',
  'Income_Pasif',
  'Expense_Rutin',
  'DTA_Pct',
  'FF_Ratio_Pct'
];

const VALID_AKUN_TIPE = ['Bank', 'E-Wallet', 'Tunai', 'Kartu Kredit'];
const VALID_KAT_JENIS = ['Income', 'Expense', 'Transfer', 'Adjustment'];
const VALID_TX_TIPE = ['Income', 'Expense'];
const VALID_GOAL_ARAH = ['ADD', 'WITHDRAW'];
const VALID_BILL_JENIS = ['Rutin', 'CC_PayLater'];
const VALID_BILL_FREK = ['Monthly', 'Weekly', 'Yearly', 'One-time'];
const VALID_ASSET_JENIS = ['Reksadana', 'Saham', 'Emas', 'Obligasi', 'Deposito', 'Kripto', 'Lainnya'];
const VALID_ASSET_KELAS = ['RDPU', 'Saham/ETF', 'SBN/Obligasi', 'Deposito', 'Emas/LM', 'Kripto', 'Lainnya'];
const VALID_ASSET_CASHFLOW = ['Yield Tunai', 'Akumulasi NAB', 'Non-Yield'];
const VALID_ASSET_LIKUIDITAS = ['Cair', 'Menengah', 'Jangka Panjang'];
const VALID_ASSET_STATUS = ['ACTIVE', 'TERJUAL', 'DELETED'];
const VALID_LIAB_KATEGORI = ['KPR', 'Kredit_Kendaraan', 'Pinjaman_Bank', 'Utang_Pribadi', 'Lainnya'];
const VALID_LIAB_STATUS = ['ACTIVE', 'LUNAS', 'DELETED'];
const VALID_THEME_MODES = ['light', 'dark', 'auto'];

const BLOCKED_SETTING_KEYS = {
  API_TOKEN: true,
  GEMINI_API_KEY: true,
  API_URL: true,
  API_KEY: true,
  AUTH_TOKEN: true,
  SECRET: true,
  PASSWORD: true
};

const KPI_LABEL_KEYS = [
  'Total_Saldo_Non_Utang',
  'Total_Kewajiban_CC',
  'Total_Nilai_Investasi',
  'Nilai_Kekayaan',
  'Pemasukan_Bulan_Ini',
  'Pengeluaran_Bulan_Ini',
  'Surplus_Bulan_Ini',
  'Rasio_Tabungan_Pct',
  'Pemasukan_Bulan_Lalu',
  'Pengeluaran_Bulan_Lalu',
  'Rasio_Tabungan_Bulan_Lalu_Pct',
  'Delta_Pengeluaran_Pct',
  'Delta_Pemasukan_Pct',
  'Delta_Rasio_Tabungan_Poin',
  'Total_Tagihan_CC_Pending',
  'Total_Tagihan_Rutin_Pending',
  'Total_Tagihan_Pending',
  'Jumlah_Transaksi_Bulan_Ini',
  'Skor_Kesehatan',
  'Label_Status_Keuangan'
];

// =====================================================================
// SETUP & MIGRASI IDEMPOTEN V2.0 (AMAN UNTUK SPREADSHEET LIVE)
// =====================================================================

/**
 * Menambahkan kolom V2 di Portofolio_Investasi (L:Q) dan membuat tab
 * Daftar_Liabilitas serta Snapshot_Neraca jika belum ada.
 * DILARANG menghapus/menimpa data existing pada tab lain.
 */
function setupV2Sheets() {
  const ss = getSpreadsheet_();
  const report = [];

  // 1. Perluas Portofolio_Investasi (append L1:Q1 tanpa mengubah A:K)
  const assetSheet = ss.getSheetByName(SHEETS.ASSET.name);
  if (!assetSheet) {
    throw new Error('Tab "' + SHEETS.ASSET.name + '" tidak ditemukan. Pastikan spreadsheet sudah memiliki skema dasar.');
  }
  const currentMaxCols = assetSheet.getMaxColumns();
  if (currentMaxCols < SHEETS.ASSET.totalCols) {
    assetSheet.insertColumnsAfter(currentMaxCols, SHEETS.ASSET.totalCols - currentMaxCols);
    report.push('Menambah ' + (SHEETS.ASSET.totalCols - currentMaxCols) + ' kolom pada ' + SHEETS.ASSET.name);
  }
  const existingV2Headers = assetSheet.getRange(1, 12, 1, ASSET_V2_HEADERS.length).getValues()[0];
  let assetHeaderUpdated = false;
  for (let i = 0; i < ASSET_V2_HEADERS.length; i++) {
    if (!String(existingV2Headers[i] || '').trim()) {
      assetSheet.getRange(1, 12 + i).setValue(ASSET_V2_HEADERS[i]);
      assetHeaderUpdated = true;
    }
  }
  if (assetHeaderUpdated) {
    assetSheet.getRange(1, 12, 1, ASSET_V2_HEADERS.length).setFontWeight('bold');
    report.push('Menambahkan header L:Q pada ' + SHEETS.ASSET.name);
  } else {
    report.push('Header L:Q pada ' + SHEETS.ASSET.name + ' sudah lengkap');
  }

  // 2. Tab baru Daftar_Liabilitas
  let liabSheet = ss.getSheetByName(SHEETS.LIAB.name);
  if (!liabSheet) {
    liabSheet = ss.insertSheet(SHEETS.LIAB.name);
    liabSheet.getRange(1, 1, 1, LIAB_HEADERS.length).setValues([LIAB_HEADERS]).setFontWeight('bold');
    liabSheet.setFrozenRows(1);
    report.push('Membuat tab baru ' + SHEETS.LIAB.name);
  } else {
    const h = liabSheet.getRange(1, 1, 1, LIAB_HEADERS.length).getValues()[0];
    if (!String(h[0] || '').trim()) {
      liabSheet.getRange(1, 1, 1, LIAB_HEADERS.length).setValues([LIAB_HEADERS]).setFontWeight('bold');
      liabSheet.setFrozenRows(1);
      report.push('Mengisi header pada tab ' + SHEETS.LIAB.name);
    } else {
      report.push('Tab ' + SHEETS.LIAB.name + ' sudah ada');
    }
  }

  // 3. Tab baru Snapshot_Neraca
  let snapSheet = ss.getSheetByName(SHEETS.SNAP.name);
  if (!snapSheet) {
    snapSheet = ss.insertSheet(SHEETS.SNAP.name);
    snapSheet.getRange(1, 1, 1, SNAP_HEADERS.length).setValues([SNAP_HEADERS]).setFontWeight('bold');
    snapSheet.setFrozenRows(1);
    report.push('Membuat tab baru ' + SHEETS.SNAP.name);
  } else {
    const h = snapSheet.getRange(1, 1, 1, SNAP_HEADERS.length).getValues()[0];
    if (!String(h[0] || '').trim()) {
      snapSheet.getRange(1, 1, 1, SNAP_HEADERS.length).setValues([SNAP_HEADERS]).setFontWeight('bold');
      snapSheet.setFrozenRows(1);
      report.push('Mengisi header pada tab ' + SHEETS.SNAP.name);
    } else {
      report.push('Tab ' + SHEETS.SNAP.name + ' sudah ada');
    }
  }

  // 4. Pastikan default seed key V2 hanya ditambahkan jika belum ada (tanpa menimpa value live)
  const settingsSheet = ss.getSheetByName(SHEETS.SETTINGS.name);
  if (settingsSheet) {
    const existingRows = readSettingsRows_(settingsSheet);
    const existingKeys = {};
    existingRows.forEach(function (r) { existingKeys[r.Key] = true; });
    const defaultsToSeed = [
      { Key: 'VERSI_APP', Value: APP_BRAND_NAME, Keterangan: 'Versi aplikasi Launa Finance Pro' },
      { Key: 'TARGET_ALOKASI_KAS_PCT', Value: '20', Keterangan: 'Target alokasi Kas Cair (%)' },
      { Key: 'TARGET_ALOKASI_YIELD_PCT', Value: '70', Keterangan: 'Target alokasi Aset Arus Kas / Yield (%)' },
      { Key: 'TARGET_ALOKASI_EMAS_PCT', Value: '10', Keterangan: 'Target alokasi Emas / Non-Yield (%)' },
      { Key: 'ASUMSI_YIELD_BERSIH_PCT', Value: '6', Keterangan: 'Asumsi yield bersih tahunan untuk Target Aset FF (%)' }
    ];
    defaultsToSeed.forEach(function (item) {
      if (!existingKeys[item.Key]) {
        const nextRow = findFirstEmptyRowByColA_(settingsSheet);
        settingsSheet.getRange(nextRow, 2).setNumberFormat('@');
        settingsSheet.getRange(nextRow, 1, 1, 3).setValues([[item.Key, item.Value, item.Keterangan]]);
        report.push('Menambah default setting ' + item.Key);
      }
    });
  }

  SpreadsheetApp.flush();
  Logger.log('[' + APP_BRAND_NAME + '] setupV2Sheets selesai:\n- ' + report.join('\n- '));
  return { status: 'ok', brand: APP_BRAND_NAME, report: report };
}

/**
 * Trigger otomatis tanggal 1 dini hari (00:30 WITA).
 * WAJIB menghitung Periode sebagai BULAN SEBELUMNYA:
 * Contoh: jalan 2027-01-01 00:30 WITA -> menyimpan Periode '2026-12'.
 */
function autoSnapshotPreviousMonth() {
  const currentYm = todayStr_().slice(0, 7);
  const prevYm = shiftMonth_(currentYm, -1);
  const res = recordMonthlySnapshot(prevYm);
  Logger.log('[' + APP_BRAND_NAME + '] autoSnapshotPreviousMonth -> Periode ' + prevYm + ' | Status: ' + res.status);
  return res;
}

/**
 * Memasang time-driven trigger bulanan tanggal 1 jam 00:30 WITA tanpa duplikat.
 */
function installMonthlySnapshotTrigger() {
  const handlerName = 'autoSnapshotPreviousMonth';
  const existing = ScriptApp.getProjectTriggers();
  let removed = 0;
  existing.forEach(function (t) {
    if (t.getHandlerFunction() === handlerName) {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });

  ScriptApp.newTrigger(handlerName)
    .timeBased()
    .onMonthDay(1)
    .atHour(0)
    .nearMinute(30)
    .inTimezone(TZ)
    .create();

  const msg = '[' + APP_BRAND_NAME + '] Trigger ' + handlerName + ' terpasang (tanggal 1, ~00:30 WITA). Trigger lama dihapus: ' + removed;
  Logger.log(msg);
  return { status: 'ok', message: msg, removed_old: removed };
}

/**
 * Upsert 1 baris Snapshot_Neraca berdasarkan Periode (YYYY-MM).
 */
function recordMonthlySnapshot(periodeOverride) {
  const ss = getSpreadsheet_();
  ensureSnapshotSheet_(ss);

  const dashSheet = getSheet_(ss, SHEETS.DASH.name);
  const dashParsed = parseRekapDashboard_(dashSheet);
  const targetPeriode = (periodeOverride && isValidMonth_(String(periodeOverride).trim()))
    ? String(periodeOverride).trim()
    : (dashParsed.bulanAktif || todayStr_().slice(0, 7));

  const masterAkun = readMasterAkun_(ss);
  const allTx = readAllTx_(ss);
  const assets = readAssets_(ss);
  const liabs = readLiabilitiesSafe_(ss);

  const summary = computeBalanceSheetSummary_(masterAkun, assets, liabs, allTx, targetPeriode);
  const rowObj = {
    Periode: targetPeriode,
    Tgl_Rekam: todayStr_(),
    Kas_Cair: summary.Kas_Cair,
    Invest_Yield: summary.Invest_Yield,
    Invest_NonYield: summary.Invest_NonYield,
    Liab_CC: summary.Liab_CC,
    Liab_Cicilan: summary.Liab_Cicilan,
    Total_Aset: summary.Total_Aset,
    Total_Liabilitas: summary.Total_Liabilitas,
    Net_Worth: summary.Net_Worth,
    Income_Aktif: summary.Income_Aktif,
    Income_Pasif: summary.Income_Pasif,
    Expense_Rutin: summary.Expense_Rutin,
    DTA_Pct: summary.DTA_Pct === null ? '' : summary.DTA_Pct,
    FF_Ratio_Pct: summary.FF_Ratio_Pct
  };

  const snapSheet = getSheet_(ss, SHEETS.SNAP.name);
  const existing = readSnapshotsSafe_(ss).find(function (s) { return s.Periode === targetPeriode; });
  const targetRow = existing ? existing._row : findFirstEmptyRowByColA_(snapSheet);

  const rowVals = [[
    rowObj.Periode,
    rowObj.Tgl_Rekam,
    rowObj.Kas_Cair,
    rowObj.Invest_Yield,
    rowObj.Invest_NonYield,
    rowObj.Liab_CC,
    rowObj.Liab_Cicilan,
    rowObj.Total_Aset,
    rowObj.Total_Liabilitas,
    rowObj.Net_Worth,
    rowObj.Income_Aktif,
    rowObj.Income_Pasif,
    rowObj.Expense_Rutin,
    rowObj.DTA_Pct,
    rowObj.FF_Ratio_Pct
  ]];

  snapSheet.getRange(targetRow, 1).setNumberFormat('@');
  snapSheet.getRange(targetRow, 2).setNumberFormat('@');
  snapSheet.getRange(targetRow, 1, 1, SNAP_HEADERS.length).setValues(rowVals);
  snapSheet.getRange(targetRow, 3, 1, 11).setNumberFormat('#,##0');
  SpreadsheetApp.flush();

  return {
    status: 'ok',
    message: existing
      ? 'Snapshot periode ' + targetPeriode + ' diperbarui (upsert).'
      : 'Snapshot periode ' + targetPeriode + ' berhasil disimpan.',
    data: {
      snapshot: rowObj,
      upserted: Boolean(existing),
      summary: summary
    }
  };
}

// =====================================================================
// ENTRY POINTS: doGet & doPost
// =====================================================================

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (!isAuthorized_(params.token)) {
      return jsonResponse_('error', 'Token tidak valid atau API_TOKEN belum dikonfigurasi.', null, 'UNAUTHORIZED');
    }

    const action = String(params.action || 'INIT').trim().toUpperCase();
    const ss = getSpreadsheet_();

    if (action === 'INIT') {
      const requestedBulan = (params.bulan !== undefined && params.bulan !== null) ? String(params.bulan).trim() : '';
      const res = handleInit_(ss, requestedBulan);
      if (res.status === 'error') {
        return jsonResponse_('error', res.message, null, res.code);
      }
      return jsonResponse_('ok', 'Data INIT berhasil dimuat.', res.data);
    }

    if (action === 'TRANSACTIONS') {
      const res = handleGetTransactions_(ss, params);
      if (res.status === 'error') {
        return jsonResponse_('error', res.message, null, res.code);
      }
      return jsonResponse_('ok', 'Daftar transaksi berhasil dimuat.', res.data);
    }

    return jsonResponse_('error', 'Action GET tidak dikenali: ' + action, null, 'VALIDATION');
  } catch (err) {
    return handleException_(err);
  }
}

function doPost(e) {
  let payload;
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    payload = JSON.parse(raw);
  } catch (err) {
    return jsonResponse_('error', 'Body JSON POST tidak valid.', null, 'VALIDATION');
  }

  if (!isAuthorized_(payload.token)) {
    return jsonResponse_('error', 'Token tidak valid atau API_TOKEN belum dikonfigurasi.', null, 'UNAUTHORIZED');
  }

  const action = String(payload.action || '').trim().toUpperCase();
  if (!action) {
    return jsonResponse_('error', 'Field "action" wajib diisi.', null, 'VALIDATION');
  }

  // PARSE_RECEIPT tidak menulis ke Spreadsheet sehingga tidak perlu ScriptLock
  if (action === 'PARSE_RECEIPT') {
    try {
      return handleParseReceipt_(payload);
    } catch (err) {
      return handleException_(err);
    }
  }

  const idBatch = String(payload.id_batch || '').trim();
  const confirmWarning = payload.confirm_warning === true;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) {
    return jsonResponse_('error', 'Server sedang sibuk memproses transaksi lain. Silakan coba lagi.', null, 'LOCK_TIMEOUT');
  }

  try {
    if (idBatch) {
      const cached = getBatchCache_(action, idBatch);
      if (cached) {
        return jsonResponse_('ok', 'Permintaan sudah diproses sebelumnya (idempoten).', cached);
      }
    }

    const ss = getSpreadsheet_();
    let result;

    switch (action) {
      // Transaksi
      case 'CREATE_TX':
        result = handleCreateTx_(ss, payload, idBatch, confirmWarning, null);
        break;
      case 'UPDATE_TX':
        result = handleUpdateTx_(ss, payload);
        break;
      case 'DELETE_TX':
        result = handleDeleteTx_(ss, payload);
        break;

      // Akun
      case 'CREATE_ACCOUNT':
        result = handleCreateAccount_(ss, payload);
        break;
      case 'UPDATE_ACCOUNT':
        result = handleUpdateAccount_(ss, payload);
        break;
      case 'ADJUST_SALDO':
        result = handleAdjustSaldo_(ss, payload, idBatch);
        break;
      case 'DELETE_ACCOUNT':
        result = handleDeleteAccount_(ss, payload);
        break;

      // Goals Tabungan
      case 'CREATE_GOAL':
        result = handleCreateGoal_(ss, payload, idBatch);
        break;
      case 'UPDATE_GOAL':
        result = handleUpdateGoal_(ss, payload);
        break;
      case 'ADJUST_GOAL':
        result = handleAdjustGoal_(ss, payload, idBatch, confirmWarning);
        break;
      case 'DELETE_GOAL':
        result = handleDeleteGoal_(ss, payload);
        break;

      // Tagihan
      case 'CREATE_BILL':
        result = handleCreateBill_(ss, payload);
        break;
      case 'UPDATE_BILL':
        result = handleUpdateBill_(ss, payload);
        break;
      case 'PAY_BILL':
        result = handlePayBill_(ss, payload, idBatch, confirmWarning);
        break;
      case 'UNPAY_BILL':
        result = handleUnpayBill_(ss, payload);
        break;
      case 'DELETE_BILL':
        result = handleDeleteBill_(ss, payload);
        break;

      // Portofolio Investasi (mendukung kontrak V1 & V2)
      case 'CREATE_ASSET':
      case 'CREATE_INVEST':
        result = handleCreateAsset_(ss, payload);
        break;
      case 'UPDATE_ASSET':
      case 'UPDATE_INVEST':
        result = handleUpdateAsset_(ss, payload);
        break;
      case 'SAVE_ASSET':
        result = payload.ID_Aset ? handleUpdateAsset_(ss, payload) : handleCreateAsset_(ss, payload);
        break;
      case 'UPDATE_INVEST_PRICE':
      case 'QUICK_UPDATE_ASSET_PRICE':
        result = handleUpdateInvestPrice_(ss, payload);
        break;
      case 'DELETE_ASSET':
      case 'DELETE_INVEST':
        result = handleDeleteAsset_(ss, payload);
        break;

      // Liabilitas (V2.0)
      case 'SAVE_LIABILITY':
        result = handleSaveLiability_(ss, payload);
        break;
      case 'PAY_LIABILITY':
        result = handlePayLiability_(ss, payload, idBatch, confirmWarning);
        break;
      case 'DELETE_LIABILITY':
        result = handleDeleteLiability_(ss, payload);
        break;

      // Snapshot Neraca (V2.0)
      case 'SAVE_SNAPSHOT':
        result = recordMonthlySnapshot(payload.Periode || payload.periode || '');
        break;

      // Budgeting
      case 'UPSERT_BUDGET':
        result = handleUpsertBudget_(ss, payload);
        break;
      case 'COPY_BUDGET_PREV':
        result = handleCopyBudgetPrev_(ss, payload);
        break;
      case 'DELETE_BUDGET':
        result = handleDeleteBudget_(ss, payload);
        break;

      // Pengaturan (mendukung UPDATE_SETTINGS, SAVE_SETTINGS, UPDATE_SETTING)
      case 'UPDATE_SETTINGS':
      case 'SAVE_SETTINGS':
      case 'UPDATE_SETTING':
        result = handleUpdateSettings_(ss, payload);
        break;

      default:
        return jsonResponse_('error', 'Action POST tidak dikenali: ' + action, null, 'VALIDATION');
    }

    if (result && result.status === 'ok') {
      SpreadsheetApp.flush();
      if (idBatch && result.data) {
        setBatchCache_(action, idBatch, result.data);
      }
      return jsonResponse_('ok', result.message || 'Berhasil.', result.data || {});
    }

    if (result && result.status === 'warning') {
      return jsonResponse_('warning', result.message || 'Peringatan terdeteksi.', null, result.code || 'DUPLICATE_REF_OR_SIMILAR', result.conflicts || []);
    }

    if (result && result.status === 'error') {
      return jsonResponse_('error', result.message || 'Terjadi kesalahan.', null, result.code || 'VALIDATION');
    }

    return jsonResponse_('ok', 'Selesai.', result || {});
  } catch (err) {
    return handleException_(err);
  } finally {
    lock.releaseLock();
  }
}

// =====================================================================
// HANDLERS GET: INIT & TRANSACTIONS (PATCH QA #5: VALIDASI BULAN)
// =====================================================================

function handleInit_(ss, requestedBulan) {
  if (requestedBulan !== '' && !isValidMonth_(requestedBulan)) {
    return err_('VALIDATION', 'Parameter "bulan" wajib berformat YYYY-MM (contoh: 2026-08).');
  }

  const dashSheet = getSheet_(ss, SHEETS.DASH.name);
  const dashParsed = parseRekapDashboard_(dashSheet);

  const sheetBulanAktif = dashParsed.bulanAktif || Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  const bulanAktif = requestedBulan !== '' ? requestedBulan : sheetBulanAktif;
  const bulanLalu = (bulanAktif === sheetBulanAktif && isValidMonth_(dashParsed.bulanLalu))
    ? dashParsed.bulanLalu
    : shiftMonth_(bulanAktif, -1);

  const masterAkun = readMasterAkun_(ss);
  const masterKategori = readMasterKategori_(ss);
  const allTx = readAllTx_(ss);
  const goalsTabungan = readGoals_(ss);
  const logMutasiGoal = readGoalLogs_(ss);
  const tagihanRutin = readBills_(ss);
  const portofolioInvestasi = readAssets_(ss);
  const liabilitasList = readLiabilitiesSafe_(ss);
  const snapshotsList = readSnapshotsSafe_(ss);
  const budgetingBulanan = readBudgets_(ss);
  const pengaturanApp = readSettings_(ss);

  const akunMap = buildMap_(masterAkun, 'ID_Akun');
  const katMap = buildKatMap_(masterKategori);
  const settingsMap = buildSettingsMap_(pengaturanApp);

  const activeAkun = masterAkun.filter(isActive_).map(stripRow_);
  const activeKategori = masterKategori.filter(isActive_);
  const activeGoals = goalsTabungan.filter(isActive_).map(stripRow_);
  const activeGoalLogs = logMutasiGoal.filter(isActive_).sort(sortDateDesc_).map(stripRow_);
  const activeBills = tagihanRutin.filter(isActive_).map(stripRow_);
  const activeAssets = portofolioInvestasi.filter(isAssetActive_).map(stripRow_);
  const activeLiabilities = liabilitasList.filter(function (l) {
    return String(l.Status || '').toUpperCase() !== 'DELETED';
  }).map(stripRow_);
  const cleanSnapshots = snapshotsList.map(stripRow_).sort(function (a, b) {
    return a.Periode < b.Periode ? -1 : (a.Periode > b.Periode ? 1 : 0);
  });
  const activeBudgets = budgetingBulanan.filter(isActive_).map(stripRow_);

  const txBulanIni = allTx
    .filter(function (tx) { return tx.Status === 'ACTIVE' && tx.Tanggal.slice(0, 7) === bulanAktif; })
    .map(function (tx) { return enrichTx_(tx, akunMap); })
    .sort(sortTxDesc_);

  const isSameMonthAsSheet = (bulanAktif === sheetBulanAktif);

  const dashboardKpi = (isSameMonthAsSheet && dashParsed.kpiValid)
    ? dashParsed.kpi
    : computeDashboardKpi_(masterAkun, allTx, tagihanRutin, portofolioInvestasi, bulanAktif, bulanLalu, settingsMap);

  const pengeluaranKategori = (isSameMonthAsSheet && dashParsed.kategoriValid)
    ? enrichKategoriRekap_(dashParsed.kategori, katMap)
    : computeExpenseByCategory_(txBulanIni, katMap);

  const tren6Bulan = (isSameMonthAsSheet && dashParsed.trenValid)
    ? dashParsed.tren
    : computeTren6Bulan_(allTx, bulanAktif);

  const balanceSheetSummary = computeBalanceSheetSummary_(masterAkun, portofolioInvestasi, liabilitasList, allTx, bulanAktif);

  return {
    status: 'ok',
    data: {
      app_brand: APP_BRAND_NAME,
      bulan_aktif: bulanAktif,
      bulan_lalu: bulanLalu,
      dashboard_kpi: dashboardKpi,
      balance_sheet_summary: balanceSheetSummary,
      pengeluaran_kategori: pengeluaranKategori,
      tren_6_bulan: tren6Bulan,
      master_akun: activeAkun,
      master_kategori: activeKategori,
      log_transaksi_bulan_ini: txBulanIni,
      goals_tabungan: activeGoals,
      log_mutasi_goal: activeGoalLogs,
      tagihan_rutin: activeBills,
      portofolio_investasi: activeAssets,
      liabilitas: activeLiabilities,
      snapshots: cleanSnapshots,
      budgeting_bulanan: activeBudgets,
      pengaturan_app: pengaturanApp
    }
  };
}

function handleGetTransactions_(ss, params) {
  const dashSheet = getSheet_(ss, SHEETS.DASH.name);
  const dashMeta = findBulanAktifCell_(dashSheet);
  const sheetBulan = normalizeMonth_(dashSheet.getRange(dashMeta.row, dashMeta.col).getValue()) || Utilities.formatDate(new Date(), TZ, 'yyyy-MM');

  const rawBulan = (params.bulan !== undefined && params.bulan !== null) ? String(params.bulan).trim() : '';
  if (rawBulan !== '' && rawBulan.toUpperCase() !== 'ALL' && !isValidMonth_(rawBulan)) {
    return err_('VALIDATION', 'Parameter "bulan" wajib berformat YYYY-MM atau "ALL" (contoh: 2026-08).');
  }
  const bulanParam = rawBulan !== '' ? (rawBulan.toUpperCase() === 'ALL' ? 'ALL' : rawBulan) : sheetBulan;

  const tipeParam = String(params.tipe || 'ALL').trim().toUpperCase();
  const query = String(params.q || '').trim().toLowerCase();
  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const pageSize = Math.min(200, Math.max(1, parseInt(params.page_size || params.limit, 10) || 12));

  const masterAkun = readMasterAkun_(ss);
  const akunMap = buildMap_(masterAkun, 'ID_Akun');
  const allTx = readAllTx_(ss);

  let filtered = allTx.filter(function (tx) {
    if (tx.Status !== 'ACTIVE') return false;
    if (bulanParam !== 'ALL' && tx.Tanggal.slice(0, 7) !== bulanParam) return false;
    return true;
  });

  if (query) {
    filtered = filtered.filter(function (tx) {
      const namaAkun = akunMap[tx.ID_Akun] ? akunMap[tx.ID_Akun].Nama_Akun : '';
      const hay = (tx.Kategori + ' ' + tx.Catatan + ' ' + namaAkun + ' ' + tx.No_Ref).toLowerCase();
      return hay.indexOf(query) !== -1;
    });
  }

  let sumIncome = 0;
  let sumExpense = 0;
  filtered.forEach(function (tx) {
    if (isExcludedFromCashflow_(tx)) return;
    if (tx.Tipe === 'Income') sumIncome += tx.Nominal;
    if (tx.Tipe === 'Expense') sumExpense += tx.Nominal;
  });

  if (tipeParam === 'INCOME') {
    filtered = filtered.filter(function (tx) { return tx.Tipe === 'Income' && !isExcludedFromCashflow_(tx); });
  } else if (tipeParam === 'EXPENSE') {
    filtered = filtered.filter(function (tx) { return tx.Tipe === 'Expense' && !isExcludedFromCashflow_(tx); });
  } else if (tipeParam === 'TRANSFER') {
    filtered = filtered.filter(isTransferTx_);
  } else if (tipeParam === 'ADJUSTMENT') {
    filtered = filtered.filter(isAdjustmentTx_);
  }

  filtered.sort(sortTxDesc_);

  const totalRows = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const items = filtered.slice(startIdx, startIdx + pageSize).map(function (tx) { return enrichTx_(tx, akunMap); });

  return {
    status: 'ok',
    data: {
      items: items,
      total: totalRows,
      total_rows: totalRows,
      page: safePage,
      page_size: pageSize,
      total_pages: totalPages,
      sum_income: roundMoney_(sumIncome) || 0,
      sum_expense: roundMoney_(sumExpense) || 0
    }
  };
}

// =====================================================================
// HANDLERS POST: TRANSAKSI
// =====================================================================

function handleCreateTx_(ss, payload, idBatch, confirmWarning, options) {
  const sheet = getSheet_(ss, SHEETS.TX.name);
  const allTx = readAllTx_(ss);
  const allowSingleTransfer = Boolean(options && options.allowSingleTransfer);

  if (idBatch) {
    const existingBatch = allTx.filter(function (tx) { return tx.ID_Batch === idBatch; });
    if (existingBatch.length > 0) {
      const activeBatch = existingBatch.filter(isActive_);
      const baseGroup = (activeBatch[0] || existingBatch[0]).Transfer_Group_ID || '';
      if (activeBatch.length > 0) {
        return {
          status: 'ok',
          message: 'Batch sudah tercatat sebelumnya (idempoten).',
          data: {
            Transfer_Group_ID: baseGroup,
            transactions: activeBatch.map(stripRow_),
            idempotent: true,
            already_deleted: false
          }
        };
      }
      return {
        status: 'ok',
        message: 'Batch ini sudah pernah diproses lalu dihapus (idempoten, tidak dibuat ulang).',
        data: {
          Transfer_Group_ID: baseGroup,
          transactions: existingBatch.map(stripRow_),
          idempotent: true,
          already_deleted: true
        }
      };
    }
  }

  const tanggalStr = normalizeDateInput_(payload.Tanggal);
  if (!tanggalStr) return err_('VALIDATION', 'Tanggal wajib berformat YYYY-MM-DD yang valid.');

  const nominal = toPositiveNumber_(payload.Nominal);
  if (!nominal) return err_('VALIDATION', 'Nominal wajib lebih dari 0.');

  const noRef = String(payload.No_Ref || '').trim();
  const catatanRaw = String(payload.Catatan || '').trim();
  const isTransfer = payload.is_transfer === true;
  const nowTs = nowTimestamp_();
  const dateObj = toWitaDateObject_(tanggalStr);

  if (isTransfer) {
    const idAsal = String(payload.ID_Akun_Asal || '').trim();
    const idTujuan = String(payload.ID_Akun_Tujuan || '').trim();
    if (!idAsal || !idTujuan || idAsal === idTujuan) {
      return err_('VALIDATION', 'ID_Akun_Asal dan ID_Akun_Tujuan wajib diisi dan tidak boleh sama.');
    }

    const akunMap = buildMap_(readMasterAkun_(ss), 'ID_Akun');
    if (!akunMap[idAsal] || akunMap[idAsal].Status !== 'ACTIVE') return err_('NOT_FOUND', 'Akun asal tidak ditemukan atau tidak aktif.');
    if (!akunMap[idTujuan] || akunMap[idTujuan].Status !== 'ACTIVE') return err_('NOT_FOUND', 'Akun tujuan tidak ditemukan atau tidak aktif.');

    if (!confirmWarning) {
      const conflicts = findTxConflicts_(allTx, tanggalStr, 'Expense', KAT_TRANSFER, idAsal, nominal, noRef, idBatch);
      if (conflicts.length > 0) {
        return {
          status: 'warning',
          code: 'DUPLICATE_REF_OR_SIMILAR',
          message: 'Ditemukan No_Ref atau transaksi transfer serupa yang sudah aktif. Periksa lalu kirim ulang dengan confirm_warning: true jika memang transaksi baru.',
          conflicts: conflicts
        };
      }
    }

    const groupId = genId_('TRF');
    const idExp = genId_('TX');
    const idInc = genId_('TX');
    const catExp = catatanRaw ? ('To ' + akunMap[idTujuan].Nama_Akun + ' - ' + catatanRaw) : ('To ' + akunMap[idTujuan].Nama_Akun);
    const catInc = catatanRaw ? ('From ' + akunMap[idAsal].Nama_Akun + ' - ' + catatanRaw) : ('From ' + akunMap[idAsal].Nama_Akun);

    const rowExp = [idExp, dateObj, 'Expense', KAT_TRANSFER, idAsal, catExp, nominal, groupId, idBatch, noRef, 'ACTIVE', nowTs];
    const rowInc = [idInc, dateObj, 'Income', KAT_TRANSFER, idTujuan, catInc, nominal, groupId, idBatch, noRef, 'ACTIVE', nowTs];

    const startRow = findFirstEmptyRowsByColA_(sheet, 2);
    writeTxRows_(sheet, startRow, [rowExp, rowInc]);

    return {
      status: 'ok',
      message: 'Transfer 2-sisi berhasil dicatat.',
      data: {
        Transfer_Group_ID: groupId,
        transactions: [
          stripRow_(txFromRow_(rowExp, startRow)),
          stripRow_(txFromRow_(rowInc, startRow + 1))
        ]
      }
    };
  }

  const tipe = normalizeTxTipe_(payload.Tipe);
  if (!tipe) return err_('VALIDATION', 'Tipe transaksi wajib "Income" atau "Expense".');

  const kategori = String(payload.Kategori || '').trim();
  if (!kategori) return err_('VALIDATION', 'Kategori wajib diisi.');

  if (!allowSingleTransfer && kategori.toLowerCase() === KAT_TRANSFER.toLowerCase()) {
    return err_('VALIDATION', 'Kategori "Transfer" tidak boleh dipakai pada transaksi tunggal. Gunakan is_transfer: true dengan ID_Akun_Asal dan ID_Akun_Tujuan.');
  }

  const idAkun = String(payload.ID_Akun || '').trim();
  const akunMap = buildMap_(readMasterAkun_(ss), 'ID_Akun');
  if (!idAkun || !akunMap[idAkun] || akunMap[idAkun].Status !== 'ACTIVE') {
    return err_('NOT_FOUND', 'ID_Akun tidak ditemukan atau tidak aktif.');
  }

  if (!confirmWarning) {
    const conflicts = findTxConflicts_(allTx, tanggalStr, tipe, kategori, idAkun, nominal, noRef, idBatch);
    if (conflicts.length > 0) {
      return {
        status: 'warning',
        code: 'DUPLICATE_REF_OR_SIMILAR',
        message: 'Ditemukan No_Ref atau transaksi serupa yang sudah aktif. Periksa lalu kirim ulang dengan confirm_warning: true jika ingin tetap menyimpan.',
        conflicts: conflicts
      };
    }
  }

  const txId = genId_('TX');
  const row = [txId, dateObj, tipe, kategori, idAkun, catatanRaw, nominal, '', idBatch, noRef, 'ACTIVE', nowTs];
  const targetRow = findFirstEmptyRowByColA_(sheet);
  writeTxRows_(sheet, targetRow, [row]);

  return {
    status: 'ok',
    message: 'Transaksi berhasil dicatat.',
    data: { transactions: [stripRow_(txFromRow_(row, targetRow))] }
  };
}

function handleUpdateTx_(ss, payload) {
  const txId = String(payload.ID_Transaksi || '').trim();
  if (!txId) return err_('VALIDATION', 'ID_Transaksi wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.TX.name);
  const allTx = readAllTx_(ss);
  const target = allTx.find(function (t) { return t.ID_Transaksi === txId && t.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Transaksi tidak ditemukan atau sudah dihapus.');

  const tanggalStr = payload.Tanggal ? normalizeDateInput_(payload.Tanggal) : target.Tanggal;
  if (!tanggalStr) return err_('VALIDATION', 'Format Tanggal wajib YYYY-MM-DD yang valid.');

  const nominal = (payload.Nominal !== undefined && payload.Nominal !== '') ? toPositiveNumber_(payload.Nominal) : target.Nominal;
  if (!nominal) return err_('VALIDATION', 'Nominal wajib lebih dari 0.');

  const noRef = (payload.No_Ref !== undefined) ? String(payload.No_Ref).trim() : target.No_Ref;
  const nowTs = nowTimestamp_();
  const dateObj = toWitaDateObject_(tanggalStr);

  if (target.Transfer_Group_ID) {
    const pair = allTx.filter(function (t) { return t.Transfer_Group_ID === target.Transfer_Group_ID && t.Status === 'ACTIVE'; });
    const akunMap = buildMap_(readMasterAkun_(ss), 'ID_Akun');
    const updatedList = [];

    const idAsalOverride = payload.ID_Akun_Asal ? String(payload.ID_Akun_Asal).trim() : null;
    const idTujuanOverride = payload.ID_Akun_Tujuan ? String(payload.ID_Akun_Tujuan).trim() : null;

    if (idAsalOverride && (!akunMap[idAsalOverride] || akunMap[idAsalOverride].Status !== 'ACTIVE')) {
      return err_('NOT_FOUND', 'Akun asal baru tidak ditemukan atau tidak aktif.');
    }
    if (idTujuanOverride && (!akunMap[idTujuanOverride] || akunMap[idTujuanOverride].Status !== 'ACTIVE')) {
      return err_('NOT_FOUND', 'Akun tujuan baru tidak ditemukan atau tidak aktif.');
    }

    const asalRowRef = pair.find(function (p) { return p.Tipe === 'Expense'; });
    const tujuanRowRef = pair.find(function (p) { return p.Tipe === 'Income'; });
    const finalAsalId = idAsalOverride || (asalRowRef ? asalRowRef.ID_Akun : '');
    const finalTujuanId = idTujuanOverride || (tujuanRowRef ? tujuanRowRef.ID_Akun : '');
    if (finalAsalId && finalTujuanId && finalAsalId === finalTujuanId) {
      return err_('VALIDATION', 'Akun asal dan akun tujuan transfer tidak boleh sama.');
    }

    pair.forEach(function (tx) {
      const newAkun = (tx.Tipe === 'Expense') ? (finalAsalId || tx.ID_Akun) : (finalTujuanId || tx.ID_Akun);
      let newCatatan = tx.Catatan;

      if (payload.Catatan !== undefined || idAsalOverride || idTujuanOverride) {
        const tujuanName = (akunMap[finalTujuanId] && akunMap[finalTujuanId].Nama_Akun) ? akunMap[finalTujuanId].Nama_Akun : finalTujuanId;
        const asalName = (akunMap[finalAsalId] && akunMap[finalAsalId].Nama_Akun) ? akunMap[finalAsalId].Nama_Akun : finalAsalId;
        const rawNote = (payload.Catatan !== undefined)
          ? stripTransferPrefix_(String(payload.Catatan).trim())
          : stripTransferPrefix_(tx.Catatan);

        if (tx.Tipe === 'Expense') {
          newCatatan = rawNote ? ('To ' + tujuanName + ' - ' + rawNote) : ('To ' + tujuanName);
        } else {
          newCatatan = rawNote ? ('From ' + asalName + ' - ' + rawNote) : ('From ' + asalName);
        }
      }

      const rowArr = [tx.ID_Transaksi, dateObj, tx.Tipe, KAT_TRANSFER, newAkun, newCatatan, nominal, tx.Transfer_Group_ID, tx.ID_Batch, noRef, 'ACTIVE', nowTs];
      writeTxRows_(sheet, tx._row, [rowArr]);
      updatedList.push(stripRow_(txFromRow_(rowArr, tx._row)));
    });

    return {
      status: 'ok',
      message: 'Pasangan transfer 2-sisi berhasil diperbarui.',
      data: { transactions: updatedList }
    };
  }

  const tipe = payload.Tipe ? normalizeTxTipe_(payload.Tipe) : target.Tipe;
  if (!tipe) return err_('VALIDATION', 'Tipe transaksi wajib "Income" atau "Expense".');

  const kategori = (payload.Kategori !== undefined) ? String(payload.Kategori).trim() : target.Kategori;
  if (!kategori) return err_('VALIDATION', 'Kategori wajib diisi.');

  if (kategori.toLowerCase() === KAT_TRANSFER.toLowerCase() && target.Kategori.toLowerCase() !== KAT_TRANSFER.toLowerCase()) {
    return err_('VALIDATION', 'Kategori transaksi tunggal tidak boleh diubah menjadi "Transfer". Hapus transaksi ini lalu buat ulang sebagai Transfer 2-sisi (is_transfer: true).');
  }

  const idAkun = (payload.ID_Akun !== undefined) ? String(payload.ID_Akun).trim() : target.ID_Akun;
  const akunMap = buildMap_(readMasterAkun_(ss), 'ID_Akun');
  if (!idAkun || !akunMap[idAkun] || akunMap[idAkun].Status !== 'ACTIVE') {
    return err_('NOT_FOUND', 'ID_Akun tidak ditemukan atau tidak aktif.');
  }

  const catatan = (payload.Catatan !== undefined) ? String(payload.Catatan).trim() : target.Catatan;
  const rowArr = [target.ID_Transaksi, dateObj, tipe, kategori, idAkun, catatan, nominal, '', target.ID_Batch, noRef, 'ACTIVE', nowTs];
  writeTxRows_(sheet, target._row, [rowArr]);

  return {
    status: 'ok',
    message: 'Transaksi berhasil diperbarui.',
    data: { transactions: [stripRow_(txFromRow_(rowArr, target._row))] }
  };
}

function handleDeleteTx_(ss, payload) {
  const txId = String(payload.ID_Transaksi || '').trim();
  if (!txId) return err_('VALIDATION', 'ID_Transaksi wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.TX.name);
  const allTx = readAllTx_(ss);
  const target = allTx.find(function (t) { return t.ID_Transaksi === txId && t.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Transaksi tidak ditemukan atau sudah dihapus.');

  const nowTs = nowTimestamp_();
  const deletedIds = [];

  const clearTxCaches = function (batchId) {
    if (!batchId) return;
    removeBatchCache_('CREATE_TX', batchId);
    removeBatchCache_('ADJUST_SALDO', batchId);
    if (/_TX$/.test(batchId)) {
      const parentBatch = batchId.replace(/_TX$/, '');
      removeBatchCache_('PAY_BILL', parentBatch);
      removeBatchCache_('ADJUST_GOAL', parentBatch);
      removeBatchCache_('PAY_LIABILITY', parentBatch);
    }
  };

  if (target.Transfer_Group_ID) {
    allTx.forEach(function (t) {
      if (t.Transfer_Group_ID === target.Transfer_Group_ID && t.Status === 'ACTIVE') {
        softDeleteTxRow_(sheet, t._row, nowTs);
        deletedIds.push(t.ID_Transaksi);
        clearTxCaches(t.ID_Batch);
      }
    });
  } else {
    softDeleteTxRow_(sheet, target._row, nowTs);
    deletedIds.push(target.ID_Transaksi);
    clearTxCaches(target.ID_Batch);
  }

  return {
    status: 'ok',
    message: deletedIds.length > 1 ? 'Pasangan transfer berhasil dihapus (soft-delete).' : 'Transaksi berhasil dihapus (soft-delete).',
    data: { deleted_ids: deletedIds, Transfer_Group_ID: target.Transfer_Group_ID || '' }
  };
}

// =====================================================================
// HANDLERS POST: AKUN
// =====================================================================

function handleCreateAccount_(ss, payload) {
  const nama = String(payload.Nama_Akun || '').trim();
  const tipe = String(payload.Tipe || '').trim();
  const saldoAwal = toNumber_(payload.Saldo_Awal, 0);

  if (!nama) return err_('VALIDATION', 'Nama_Akun wajib diisi.');
  if (VALID_AKUN_TIPE.indexOf(tipe) === -1) return err_('VALIDATION', 'Tipe akun harus salah satu dari: ' + VALID_AKUN_TIPE.join(', '));

  const sheet = getSheet_(ss, SHEETS.AKUN.name);
  const id = genId_('ACC');
  const targetRow = findFirstEmptyRowByColA_(sheet);

  sheet.getRange(targetRow, 1, 1, SHEETS.AKUN.inputCols).setValues([[id, nama, tipe, saldoAwal, 'ACTIVE']]);
  sheet.getRange(targetRow, 4).setNumberFormat('#,##0');
  SpreadsheetApp.flush();

  return { status: 'ok', message: 'Akun berhasil ditambahkan.', data: stripRow_(readSingleAccount_(sheet, targetRow)) };
}

function handleUpdateAccount_(ss, payload) {
  const id = String(payload.ID_Akun || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Akun wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.AKUN.name);
  const target = readMasterAkun_(ss).find(function (a) { return a.ID_Akun === id && a.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Akun tidak ditemukan atau sudah dihapus.');

  const nama = (payload.Nama_Akun !== undefined) ? String(payload.Nama_Akun).trim() : target.Nama_Akun;
  const tipe = (payload.Tipe !== undefined) ? String(payload.Tipe).trim() : target.Tipe;
  const saldoAwal = (payload.Saldo_Awal !== undefined && payload.Saldo_Awal !== '') ? toNumber_(payload.Saldo_Awal, target.Saldo_Awal) : target.Saldo_Awal;

  if (!nama) return err_('VALIDATION', 'Nama_Akun tidak boleh kosong.');
  if (VALID_AKUN_TIPE.indexOf(tipe) === -1) return err_('VALIDATION', 'Tipe akun harus salah satu dari: ' + VALID_AKUN_TIPE.join(', '));

  sheet.getRange(target._row, 1, 1, SHEETS.AKUN.inputCols).setValues([[id, nama, tipe, saldoAwal, 'ACTIVE']]);
  sheet.getRange(target._row, 4).setNumberFormat('#,##0');
  SpreadsheetApp.flush();

  return { status: 'ok', message: 'Akun berhasil diperbarui.', data: stripRow_(readSingleAccount_(sheet, target._row)) };
}

function handleAdjustSaldo_(ss, payload, idBatch) {
  const id = String(payload.ID_Akun || '').trim();
  const delta = toNumber_(payload.Nominal_Delta, NaN);
  const mode = String(payload.Mode || 'TX').trim().toUpperCase();
  const catatan = String(payload.Catatan || 'Penyesuaian Saldo').trim();

  if (!id) return err_('VALIDATION', 'ID_Akun wajib diisi.');
  if (isNaN(delta) || delta === 0) return err_('VALIDATION', 'Nominal_Delta wajib angka dan tidak boleh 0.');
  if (mode !== 'TX' && mode !== 'SALDO_AWAL') return err_('VALIDATION', 'Mode harus "TX" atau "SALDO_AWAL".');

  const akunSheet = getSheet_(ss, SHEETS.AKUN.name);
  const target = readMasterAkun_(ss).find(function (a) { return a.ID_Akun === id && a.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Akun tidak ditemukan atau sudah dihapus.');

  if (mode === 'SALDO_AWAL') {
    const newSaldoAwal = roundMoney_(target.Saldo_Awal + delta);
    akunSheet.getRange(target._row, 4).setValue(newSaldoAwal).setNumberFormat('#,##0');
    SpreadsheetApp.flush();
    return {
      status: 'ok',
      message: 'Saldo Awal berhasil disesuaikan.',
      data: { mode: 'SALDO_AWAL', account: stripRow_(readSingleAccount_(akunSheet, target._row)) }
    };
  }

  const tanggalStr = payload.Tanggal ? normalizeDateInput_(payload.Tanggal) : todayStr_();
  if (!tanggalStr) return err_('VALIDATION', 'Tanggal wajib berformat YYYY-MM-DD yang valid.');

  const txTipe = delta > 0 ? 'Income' : 'Expense';
  const txRes = handleCreateTx_(ss, {
    Tanggal: tanggalStr,
    Tipe: txTipe,
    Kategori: KAT_ADJUSTMENT,
    ID_Akun: id,
    Catatan: catatan,
    Nominal: Math.abs(delta),
    No_Ref: String(payload.No_Ref || '').trim()
  }, idBatch, true, null);

  if (txRes.status !== 'ok') return txRes;
  if (txRes.data && txRes.data.already_deleted) {
    return {
      status: 'ok',
      message: 'Penyesuaian saldo untuk batch ini sudah pernah diproses lalu dihapus (idempoten, tidak dibuat ulang).',
      data: {
        mode: 'TX',
        account: stripRow_(readSingleAccount_(akunSheet, target._row)),
        transactions: txRes.data.transactions || [],
        idempotent: true,
        already_deleted: true
      }
    };
  }

  SpreadsheetApp.flush();
  return {
    status: 'ok',
    message: 'Penyesuaian saldo (kategori Penyesuaian Saldo) berhasil dicatat.',
    data: {
      mode: 'TX',
      account: stripRow_(readSingleAccount_(akunSheet, target._row)),
      transactions: txRes.data.transactions
    }
  };
}

function handleDeleteAccount_(ss, payload) {
  const id = String(payload.ID_Akun || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Akun wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.AKUN.name);
  const target = readMasterAkun_(ss).find(function (a) { return a.ID_Akun === id && a.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Akun tidak ditemukan atau sudah dihapus.');

  const activeTxCount = readAllTx_(ss).filter(function (tx) {
    return tx.Status === 'ACTIVE' && tx.ID_Akun === id;
  }).length;
  if (activeTxCount > 0) {
    return err_(
      'VALIDATION',
      'Akun "' + target.Nama_Akun + '" tidak dapat dihapus karena masih digunakan oleh ' + activeTxCount + ' transaksi aktif. Hapus atau pindahkan transaksi terkait terlebih dahulu.'
    );
  }

  sheet.getRange(target._row, 5).setValue('DELETED');
  return { status: 'ok', message: 'Akun berhasil dihapus (soft-delete).', data: { ID_Akun: id } };
}

// =====================================================================
// HANDLERS POST: GOALS TABUNGAN
// =====================================================================

function handleCreateGoal_(ss, payload, idBatch) {
  const nama = String(payload.Nama_Goal || '').trim();
  const targetNom = toPositiveNumber_(payload.Nominal_Target);
  const tenggat = String(payload.Tenggat_Bulan_Tahun || '').trim();
  const idAkun = String(payload.ID_Akun_Terkait || '').trim();

  const hasNominalAwal = payload.Nominal_Awal !== undefined && payload.Nominal_Awal !== null && String(payload.Nominal_Awal).trim() !== '';
  const nominalAwalNum = hasNominalAwal ? toNumber_(payload.Nominal_Awal, NaN) : 0;
  if (isNaN(nominalAwalNum) || nominalAwalNum < 0) {
    return err_('VALIDATION', 'Nominal_Awal wajib angka >= 0.');
  }
  const nominalAwal = roundMoney_(nominalAwalNum);
  const initBatchId = idBatch ? (idBatch + '_INIT') : '';

  if (!nama) return err_('VALIDATION', 'Nama_Goal wajib diisi.');
  if (!targetNom) return err_('VALIDATION', 'Nominal_Target wajib lebih dari 0.');
  if (tenggat && !isValidMonth_(tenggat)) return err_('VALIDATION', 'Tenggat_Bulan_Tahun wajib berformat YYYY-MM.');

  const logSheet = getSheet_(ss, SHEETS.GOAL_LOG.name);
  if (initBatchId) {
    const dupLog = readGoalLogs_(ss).find(function (l) { return l.ID_Batch === initBatchId; });
    if (dupLog) {
      const existingGoal = readGoals_(ss).find(function (g) { return g.ID_Goal === dupLog.ID_Goal; });
      return {
        status: 'ok',
        message: 'Target tabungan & saldo awal sudah tercatat sebelumnya (idempoten).',
        data: existingGoal ? stripRow_(existingGoal) : { ID_Goal: dupLog.ID_Goal, idempotent: true }
      };
    }
  }

  const sheet = getSheet_(ss, SHEETS.GOAL.name);
  const id = genId_('GOL');
  const targetRow = findFirstEmptyRowByColA_(sheet);

  sheet.getRange(targetRow, 4).setNumberFormat('@');
  sheet.getRange(targetRow, 1, 1, SHEETS.GOAL.inputCols).setValues([[id, nama, targetNom, tenggat, idAkun, 'ACTIVE']]);
  sheet.getRange(targetRow, 3).setNumberFormat('#,##0');

  if (nominalAwal > 0) {
    const mutasiId = genId_('MGL');
    const dateObj = toWitaDateObject_(todayStr_());
    const logRow = [mutasiId, id, 'ADD', nominalAwal, dateObj, 'NO', '', 'Saldo awal target', 'ACTIVE', initBatchId];
    const logTargetRow = findFirstEmptyRowByColA_(logSheet);
    logSheet.getRange(logTargetRow, 1, 1, SHEETS.GOAL_LOG.inputCols).setValues([logRow]);
    logSheet.getRange(logTargetRow, 4).setNumberFormat('#,##0');
    logSheet.getRange(logTargetRow, 5).setNumberFormat(DATE_FMT);
  }

  SpreadsheetApp.flush();
  return { status: 'ok', message: 'Target tabungan berhasil ditambahkan.', data: stripRow_(readSingleGoal_(sheet, targetRow)) };
}

function handleUpdateGoal_(ss, payload) {
  const id = String(payload.ID_Goal || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Goal wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.GOAL.name);
  const target = readGoals_(ss).find(function (g) { return g.ID_Goal === id && g.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Target tabungan tidak ditemukan atau sudah dihapus.');

  const nama = (payload.Nama_Goal !== undefined) ? String(payload.Nama_Goal).trim() : target.Nama_Goal;
  const targetNom = (payload.Nominal_Target !== undefined && payload.Nominal_Target !== '') ? toPositiveNumber_(payload.Nominal_Target) : target.Nominal_Target;
  const tenggat = (payload.Tenggat_Bulan_Tahun !== undefined) ? String(payload.Tenggat_Bulan_Tahun).trim() : target.Tenggat_Bulan_Tahun;
  const idAkun = (payload.ID_Akun_Terkait !== undefined) ? String(payload.ID_Akun_Terkait).trim() : target.ID_Akun_Terkait;

  if (!nama) return err_('VALIDATION', 'Nama_Goal tidak boleh kosong.');
  if (!targetNom) return err_('VALIDATION', 'Nominal_Target wajib lebih dari 0.');
  if (tenggat && !isValidMonth_(tenggat)) return err_('VALIDATION', 'Tenggat_Bulan_Tahun wajib berformat YYYY-MM.');

  sheet.getRange(target._row, 4).setNumberFormat('@');
  sheet.getRange(target._row, 1, 1, SHEETS.GOAL.inputCols).setValues([[id, nama, targetNom, tenggat, idAkun, 'ACTIVE']]);
  sheet.getRange(target._row, 3).setNumberFormat('#,##0');
  SpreadsheetApp.flush();

  return { status: 'ok', message: 'Target tabungan berhasil diperbarui.', data: stripRow_(readSingleGoal_(sheet, target._row)) };
}

function handleAdjustGoal_(ss, payload, idBatch, confirmWarning) {
  const logSheet = getSheet_(ss, SHEETS.GOAL_LOG.name);
  const existingLogs = readGoalLogs_(ss);

  if (idBatch) {
    const dupLog = existingLogs.find(function (l) { return l.ID_Batch === idBatch; });
    if (dupLog) {
      if (dupLog.Status === 'ACTIVE') {
        return {
          status: 'ok',
          message: 'Mutasi target sudah tercatat sebelumnya (idempoten).',
          data: { mutasi: stripRow_(dupLog), idempotent: true, already_deleted: false }
        };
      }
      return {
        status: 'ok',
        message: 'Mutasi target untuk batch ini sudah pernah diproses lalu dihapus (idempoten, tidak dibuat ulang).',
        data: { mutasi: stripRow_(dupLog), idempotent: true, already_deleted: true }
      };
    }
  }

  const idGoal = String(payload.ID_Goal || '').trim();
  const arah = String(payload.Arah || '').trim().toUpperCase();
  const nominal = toPositiveNumber_(payload.Nominal);
  const tanggalStr = payload.Tanggal ? normalizeDateInput_(payload.Tanggal) : todayStr_();
  const ikutMutasiAkun = String(payload.Ikut_Mutasi_Akun || 'NO').trim().toUpperCase() === 'YES' ? 'YES' : 'NO';
  const catatan = String(payload.Catatan || (arah === 'ADD' ? 'Setor ke Target' : 'Tarik dari Target')).trim();
  const noRef = String(payload.No_Ref || '').trim();

  if (!idGoal) return err_('VALIDATION', 'ID_Goal wajib diisi.');
  if (VALID_GOAL_ARAH.indexOf(arah) === -1) return err_('VALIDATION', 'Arah mutasi wajib "ADD" atau "WITHDRAW".');
  if (!nominal) return err_('VALIDATION', 'Nominal wajib lebih dari 0.');
  if (!tanggalStr) return err_('VALIDATION', 'Tanggal wajib berformat YYYY-MM-DD yang valid.');

  const goalSheet = getSheet_(ss, SHEETS.GOAL.name);
  const goal = readGoals_(ss).find(function (g) { return g.ID_Goal === idGoal && g.Status === 'ACTIVE'; });
  if (!goal) return err_('NOT_FOUND', 'Target tabungan tidak ditemukan atau sudah dihapus.');

  if (arah === 'WITHDRAW') {
    const currentTerkumpul = computeGoalAccumulated_(existingLogs, idGoal);
    if (nominal > currentTerkumpul) {
      return err_('VALIDATION', 'Nominal tarik (Rp ' + nominal + ') melebihi dana terkumpul saat ini (Rp ' + currentTerkumpul + ').');
    }
  }

  let linkedTxId = '';
  let linkedTx = null;

  if (ikutMutasiAkun === 'YES') {
    const idAkun = String(payload.ID_Akun || goal.ID_Akun_Terkait || '').trim();
    if (!idAkun) return err_('VALIDATION', 'ID_Akun wajib diisi saat Ikut_Mutasi_Akun = "YES".');

    const txRes = handleCreateTx_(ss, {
      Tanggal: tanggalStr,
      Tipe: (arah === 'ADD' ? 'Expense' : 'Income'),
      Kategori: String(payload.Kategori || KAT_TRANSFER).trim(),
      ID_Akun: idAkun,
      Catatan: '[' + goal.Nama_Goal + '] ' + catatan,
      Nominal: nominal,
      No_Ref: noRef
    }, idBatch ? (idBatch + '_TX') : '', noRef ? Boolean(confirmWarning) : true, { allowSingleTransfer: true });

    if (txRes.status !== 'ok') return txRes;
    if (txRes.data && txRes.data.already_deleted) {
      return {
        status: 'ok',
        message: 'Transaksi mutasi target untuk batch ini sudah pernah diproses lalu dihapus (idempoten, tidak dibuat ulang).',
        data: { mutasi: null, goal: stripRow_(goal), linked_transaction: null, idempotent: true, already_deleted: true }
      };
    }
    linkedTx = txRes.data.transactions[0];
    linkedTxId = linkedTx.ID_Transaksi;
  }

  const mutasiId = genId_('MGL');
  const dateObj = toWitaDateObject_(tanggalStr);
  const row = [mutasiId, idGoal, arah, nominal, dateObj, ikutMutasiAkun, linkedTxId, catatan, 'ACTIVE', idBatch];
  const targetRow = findFirstEmptyRowByColA_(logSheet);

  logSheet.getRange(targetRow, 1, 1, SHEETS.GOAL_LOG.inputCols).setValues([row]);
  logSheet.getRange(targetRow, 4).setNumberFormat('#,##0');
  logSheet.getRange(targetRow, 5).setNumberFormat(DATE_FMT);
  SpreadsheetApp.flush();

  return {
    status: 'ok',
    message: arah === 'ADD' ? 'Dana target berhasil ditambah.' : 'Dana target berhasil ditarik/dikurangi.',
    data: {
      mutasi: stripRow_(goalLogFromRow_(row, targetRow)),
      goal: stripRow_(readSingleGoal_(goalSheet, goal._row)),
      linked_transaction: linkedTx
    }
  };
}

function handleDeleteGoal_(ss, payload) {
  const id = String(payload.ID_Goal || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Goal wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.GOAL.name);
  const target = readGoals_(ss).find(function (g) { return g.ID_Goal === id && g.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Target tabungan tidak ditemukan atau sudah dihapus.');

  sheet.getRange(target._row, 6).setValue('DELETED');
  return { status: 'ok', message: 'Target tabungan berhasil dihapus (soft-delete).', data: { ID_Goal: id } };
}

// =====================================================================
// HANDLERS POST: TAGIHAN RUTIN & CC/PAYLATER
// =====================================================================

function handleCreateBill_(ss, payload) {
  const nama = String(payload.Nama_Tagihan || '').trim();
  const jenis = String(payload.Jenis || '').trim();
  const nominal = toPositiveNumber_(payload.Nominal);
  const frekuensi = normalizeBillFreq_(payload.Frekuensi !== undefined ? payload.Frekuensi : 'Monthly');
  const idAkunDef = String(payload.ID_Akun_Default || '').trim();
  const dueParsed = parseDueDateInput_(payload.Tgl_Jatuh_Tempo, todayStr_().slice(0, 7));

  if (!nama) return err_('VALIDATION', 'Nama_Tagihan wajib diisi.');
  if (VALID_BILL_JENIS.indexOf(jenis) === -1) return err_('VALIDATION', 'Jenis tagihan harus "Rutin" atau "CC_PayLater".');
  if (!nominal) return err_('VALIDATION', 'Nominal wajib lebih dari 0.');
  if (!frekuensi) return err_('VALIDATION', 'Frekuensi harus salah satu dari: ' + VALID_BILL_FREK.join(', ') + '.');
  if (dueParsed === null) return err_('VALIDATION', 'Tgl_Jatuh_Tempo wajib berformat YYYY-MM-DD yang valid atau angka 1..31.');

  const sheet = getSheet_(ss, SHEETS.BILL.name);
  const id = genId_('BIL');
  const targetRow = findFirstEmptyRowByColA_(sheet);

  sheet.getRange(targetRow, 9).setNumberFormat('@');
  sheet.getRange(targetRow, 1, 1, SHEETS.BILL.inputCols).setValues([
    [id, nama, jenis, nominal, dueParsed.sheetValue, frekuensi, 'Pending', idAkunDef, '', 'ACTIVE', '']
  ]);
  sheet.getRange(targetRow, 4).setNumberFormat('#,##0');
  sheet.getRange(targetRow, 5).setNumberFormat(DATE_FMT);
  SpreadsheetApp.flush();

  return { status: 'ok', message: 'Tagihan berhasil ditambahkan.', data: stripRow_(readSingleBill_(sheet, targetRow)) };
}

function handleUpdateBill_(ss, payload) {
  const id = String(payload.ID_Tagihan || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Tagihan wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.BILL.name);
  const target = readBills_(ss).find(function (b) { return b.ID_Tagihan === id && b.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Tagihan tidak ditemukan atau sudah dihapus.');

  const nama = (payload.Nama_Tagihan !== undefined) ? String(payload.Nama_Tagihan).trim() : target.Nama_Tagihan;
  const jenis = (payload.Jenis !== undefined) ? String(payload.Jenis).trim() : target.Jenis;
  const nominal = (payload.Nominal !== undefined && payload.Nominal !== '') ? toPositiveNumber_(payload.Nominal) : target.Nominal;
  const frekuensi = (payload.Frekuensi !== undefined) ? normalizeBillFreq_(payload.Frekuensi) : (normalizeBillFreq_(target.Frekuensi) || target.Frekuensi);
  const idAkunDef = (payload.ID_Akun_Default !== undefined) ? String(payload.ID_Akun_Default).trim() : target.ID_Akun_Default;

  const existingYm = isValidDate_(target.Tgl_Jatuh_Tempo) ? target.Tgl_Jatuh_Tempo.slice(0, 7) : todayStr_().slice(0, 7);
  const dueParsed = (payload.Tgl_Jatuh_Tempo !== undefined && payload.Tgl_Jatuh_Tempo !== '')
    ? parseDueDateInput_(payload.Tgl_Jatuh_Tempo, existingYm)
    : parseDueDateInput_(target.Tgl_Jatuh_Tempo, existingYm);

  if (!nama) return err_('VALIDATION', 'Nama_Tagihan tidak boleh kosong.');
  if (VALID_BILL_JENIS.indexOf(jenis) === -1) return err_('VALIDATION', 'Jenis tagihan harus "Rutin" atau "CC_PayLater".');
  if (!nominal) return err_('VALIDATION', 'Nominal wajib lebih dari 0.');
  if (!frekuensi) return err_('VALIDATION', 'Frekuensi harus salah satu dari: ' + VALID_BILL_FREK.join(', ') + '.');
  if (dueParsed === null) return err_('VALIDATION', 'Tgl_Jatuh_Tempo wajib berformat YYYY-MM-DD yang valid atau angka 1..31.');

  sheet.getRange(target._row, 9).setNumberFormat('@');
  sheet.getRange(target._row, 1, 1, SHEETS.BILL.inputCols).setValues([
    [id, nama, jenis, nominal, dueParsed.sheetValue, frekuensi, target.Status_Bayar, idAkunDef, target.Periode_Terakhir_Bayar, 'ACTIVE', target.ID_Transaksi_Terakhir]
  ]);
  sheet.getRange(target._row, 4).setNumberFormat('#,##0');
  sheet.getRange(target._row, 5).setNumberFormat(DATE_FMT);
  SpreadsheetApp.flush();

  return { status: 'ok', message: 'Tagihan berhasil diperbarui.', data: stripRow_(readSingleBill_(sheet, target._row)) };
}

function handlePayBill_(ss, payload, idBatch, confirmWarning) {
  const id = String(payload.ID_Tagihan || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Tagihan wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.BILL.name);
  const bill = readBills_(ss).find(function (b) { return b.ID_Tagihan === id && b.Status === 'ACTIVE'; });
  if (!bill) return err_('NOT_FOUND', 'Tagihan tidak ditemukan atau sudah dihapus.');

  const tanggalStr = payload.Tanggal ? normalizeDateInput_(payload.Tanggal) : todayStr_();
  if (!tanggalStr) return err_('VALIDATION', 'Tanggal wajib berformat YYYY-MM-DD yang valid.');
  const periode = tanggalStr.slice(0, 7);

  const hasNominalPayload = payload.Nominal !== undefined && payload.Nominal !== null && String(payload.Nominal).trim() !== '';
  const nominalBayar = hasNominalPayload ? toPositiveNumber_(payload.Nominal) : bill.Nominal;
  if (!nominalBayar) return err_('VALIDATION', 'Nominal pembayaran wajib lebih dari 0.');

  const noRef = String(payload.No_Ref || '').trim();

  if (!confirmWarning && bill.Status_Bayar === 'Paid' && bill.Periode_Terakhir_Bayar === periode) {
    return {
      status: 'warning',
      code: 'DUPLICATE_REF_OR_SIMILAR',
      message: 'Tagihan "' + bill.Nama_Tagihan + '" sudah berstatus Paid pada periode ' + periode + '. Kirim ulang dengan confirm_warning: true jika ingin membayar lagi.',
      conflicts: [{ ID_Tagihan: bill.ID_Tagihan, Nama_Tagihan: bill.Nama_Tagihan, Periode_Terakhir_Bayar: bill.Periode_Terakhir_Bayar }]
    };
  }

  const buatTx = (payload.Buat_Transaksi === undefined) ? true : (payload.Buat_Transaksi === true);
  let lastTxId = '';
  let createdTxList = [];
  let transferGroupId = '';

  if (buatTx) {
    const masterAkun = readMasterAkun_(ss);
    const activeAkun = masterAkun.filter(isActive_);
    const akunMap = buildMap_(masterAkun, 'ID_Akun');

    const idAkunPembayar = String(payload.ID_Akun || bill.ID_Akun_Default || '').trim();
    if (!idAkunPembayar) return err_('VALIDATION', 'ID_Akun pembayar wajib diisi (atau set ID_Akun_Default di tagihan).');
    if (!akunMap[idAkunPembayar] || akunMap[idAkunPembayar].Status !== 'ACTIVE') {
      return err_('NOT_FOUND', 'Akun pembayar tidak ditemukan atau tidak aktif.');
    }

    if (bill.Jenis === 'CC_PayLater') {
      let idAkunTujuan = String(payload.ID_Akun_Tujuan || '').trim();
      const activeCcAccounts = activeAkun.filter(function (a) { return a.Tipe === 'Kartu Kredit'; });

      if (!idAkunTujuan) {
        if (activeCcAccounts.length === 1) {
          idAkunTujuan = activeCcAccounts[0].ID_Akun;
        } else if (activeCcAccounts.length > 1) {
          return err_('VALIDATION', 'Terdapat lebih dari 1 akun Kartu Kredit aktif. Wajib mengisi ID_Akun_Tujuan.');
        } else {
          return err_('VALIDATION', 'Tidak ada akun bertipe "Kartu Kredit" aktif untuk menerima pembayaran CC_PayLater.');
        }
      } else {
        const tujuanAcc = akunMap[idAkunTujuan];
        if (!tujuanAcc || tujuanAcc.Status !== 'ACTIVE') {
          return err_('NOT_FOUND', 'ID_Akun_Tujuan tidak ditemukan atau tidak aktif.');
        }
        if (tujuanAcc.Tipe !== 'Kartu Kredit') {
          return err_('VALIDATION', 'ID_Akun_Tujuan untuk tagihan CC_PayLater wajib bertipe "Kartu Kredit".');
        }
      }

      if (idAkunPembayar === idAkunTujuan) {
        return err_('VALIDATION', 'Akun pembayar dan akun Kartu Kredit tujuan tidak boleh sama.');
      }

      const customCatatan = String(payload.Catatan || '').trim();
      const trfRes = handleCreateTx_(ss, {
        Tanggal: tanggalStr,
        is_transfer: true,
        ID_Akun_Asal: idAkunPembayar,
        ID_Akun_Tujuan: idAkunTujuan,
        Nominal: nominalBayar,
        Catatan: customCatatan,
        No_Ref: noRef
      }, idBatch ? (idBatch + '_TX') : '', noRef ? Boolean(confirmWarning) : true, null);

      if (trfRes.status !== 'ok') return trfRes;
      if (trfRes.data && trfRes.data.already_deleted) {
        return {
          status: 'ok',
          message: 'Pembayaran untuk batch ini sudah pernah diproses lalu dibatalkan (idempoten, tidak dicatat ulang).',
          data: { bill: stripRow_(bill), transaction: null, transactions: [], Transfer_Group_ID: '', idempotent: true, already_deleted: true }
        };
      }
      createdTxList = trfRes.data.transactions || [];
      transferGroupId = trfRes.data.Transfer_Group_ID || '';
      const payerRow = createdTxList.find(function (t) { return t.Tipe === 'Expense'; }) || createdTxList[0];
      lastTxId = payerRow ? payerRow.ID_Transaksi : '';
    } else {
      const catatan = String(payload.Catatan || ('Bayar Tagihan: ' + bill.Nama_Tagihan)).trim();
      const txRes = handleCreateTx_(ss, {
        Tanggal: tanggalStr,
        Tipe: 'Expense',
        Kategori: String(payload.Kategori || 'Kebutuhan Rumah Tangga').trim(),
        ID_Akun: idAkunPembayar,
        Catatan: catatan,
        Nominal: nominalBayar,
        No_Ref: noRef
      }, idBatch ? (idBatch + '_TX') : '', noRef ? Boolean(confirmWarning) : true, null);

      if (txRes.status !== 'ok') return txRes;
      if (txRes.data && txRes.data.already_deleted) {
        return {
          status: 'ok',
          message: 'Pembayaran untuk batch ini sudah pernah diproses lalu dibatalkan (idempoten, tidak dicatat ulang).',
          data: { bill: stripRow_(bill), transaction: null, transactions: [], Transfer_Group_ID: '', idempotent: true, already_deleted: true }
        };
      }
      createdTxList = txRes.data.transactions || [];
      lastTxId = createdTxList[0] ? createdTxList[0].ID_Transaksi : '';
    }
  }

  sheet.getRange(bill._row, 7).setValue('Paid');
  sheet.getRange(bill._row, 9).setNumberFormat('@').setValue(periode);
  sheet.getRange(bill._row, 11).setValue(lastTxId);
  SpreadsheetApp.flush();

  return {
    status: 'ok',
    message: bill.Jenis === 'CC_PayLater' && createdTxList.length === 2
      ? 'Tagihan CC/PayLater "' + bill.Nama_Tagihan + '" ditandai Lunas dengan Transfer 2-sisi.'
      : 'Tagihan "' + bill.Nama_Tagihan + '" ditandai Lunas (Paid).',
    data: {
      bill: stripRow_(readSingleBill_(sheet, bill._row)),
      transaction: createdTxList[0] || null,
      transactions: createdTxList,
      Transfer_Group_ID: transferGroupId
    }
  };
}

function handleUnpayBill_(ss, payload) {
  const id = String(payload.ID_Tagihan || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Tagihan wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.BILL.name);
  const bill = readBills_(ss).find(function (b) { return b.ID_Tagihan === id && b.Status === 'ACTIVE'; });
  if (!bill) return err_('NOT_FOUND', 'Tagihan tidak ditemukan atau sudah dihapus.');

  const deletedTxIds = [];
  if (bill.ID_Transaksi_Terakhir) {
    const txSheet = getSheet_(ss, SHEETS.TX.name);
    const allTx = readAllTx_(ss);
    const refTx = allTx.find(function (t) { return t.ID_Transaksi === bill.ID_Transaksi_Terakhir; });

    if (refTx) {
      const nowTs = nowTimestamp_();
      const affectedBatches = {};
      if (refTx.Transfer_Group_ID) {
        allTx.forEach(function (t) {
          if (t.Transfer_Group_ID === refTx.Transfer_Group_ID && t.Status === 'ACTIVE') {
            softDeleteTxRow_(txSheet, t._row, nowTs);
            deletedTxIds.push(t.ID_Transaksi);
            if (t.ID_Batch) affectedBatches[t.ID_Batch] = true;
          }
        });
      } else if (refTx.Status === 'ACTIVE') {
        softDeleteTxRow_(txSheet, refTx._row, nowTs);
        deletedTxIds.push(refTx.ID_Transaksi);
        if (refTx.ID_Batch) affectedBatches[refTx.ID_Batch] = true;
      }

      Object.keys(affectedBatches).forEach(function (b) {
        removeBatchCache_('CREATE_TX', b);
        if (/_TX$/.test(b)) {
          removeBatchCache_('PAY_BILL', b.replace(/_TX$/, ''));
        }
      });
    }
  }

  sheet.getRange(bill._row, 7).setValue('Pending');
  sheet.getRange(bill._row, 9).setValue('');
  sheet.getRange(bill._row, 11).setValue('');
  SpreadsheetApp.flush();

  return {
    status: 'ok',
    message: deletedTxIds.length > 1
      ? 'Status tagihan "' + bill.Nama_Tagihan + '" dikembalikan ke Pending & pasangan transfer dihapus.'
      : 'Status tagihan "' + bill.Nama_Tagihan + '" dikembalikan ke Pending.',
    data: {
      bill: stripRow_(readSingleBill_(sheet, bill._row)),
      deleted_tx_ids: deletedTxIds
    }
  };
}

function handleDeleteBill_(ss, payload) {
  const id = String(payload.ID_Tagihan || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Tagihan wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.BILL.name);
  const target = readBills_(ss).find(function (b) { return b.ID_Tagihan === id && b.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Tagihan tidak ditemukan atau sudah dihapus.');

  sheet.getRange(target._row, 10).setValue('DELETED');
  return { status: 'ok', message: 'Tagihan berhasil dihapus (soft-delete).', data: { ID_Tagihan: id } };
}

// =====================================================================
// HANDLERS POST: PORTOFOLIO INVESTASI (A:G input | H:K rumus | L:Q V2)
// =====================================================================

function normalizeAssetStatusInput_(val) {
  const s = String(val || 'ACTIVE').trim().toUpperCase();
  if (s === 'AKTIF' || s === 'ACTIVE') return 'ACTIVE';
  if (s === 'TERJUAL' || s === 'SOLD') return 'TERJUAL';
  if (s === 'DELETED' || s === 'HAPUS') return 'DELETED';
  return '';
}

function inferAssetCashflow_(jenis, kelas) {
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
}

function inferAssetKelas_(jenis) {
  const j = String(jenis || '').toLowerCase();
  if (j.indexOf('reksadana') !== -1) return 'RDPU';
  if (j.indexOf('saham') !== -1) return 'Saham/ETF';
  if (j.indexOf('obligasi') !== -1) return 'SBN/Obligasi';
  if (j.indexOf('deposito') !== -1) return 'Deposito';
  if (j.indexOf('emas') !== -1) return 'Emas/LM';
  if (j.indexOf('kripto') !== -1) return 'Kripto';
  return 'Lainnya';
}

function handleCreateAsset_(ss, payload) {
  const nama = String(payload.Nama_Aset || '').trim();
  const jenis = String(payload.Jenis || '').trim();
  const unit = toNumber_(payload.Unit, NaN);
  const hBeli = toNumber_(payload.Harga_Beli_Rata, NaN);
  const hSk = toNumber_(payload.Harga_Sekarang, NaN);
  const statusNorm = normalizeAssetStatusInput_(payload.Status || 'ACTIVE');

  if (!nama) return err_('VALIDATION', 'Nama_Aset wajib diisi.');
  if (VALID_ASSET_JENIS.indexOf(jenis) === -1) return err_('VALIDATION', 'Jenis aset harus: ' + VALID_ASSET_JENIS.join(', '));
  if (!statusNorm || statusNorm === 'DELETED') return err_('VALIDATION', 'Status aset harus ACTIVE atau TERJUAL.');
  if (isNaN(unit) || unit < 0 || isNaN(hBeli) || hBeli < 0 || isNaN(hSk) || hSk < 0) {
    return err_('VALIDATION', 'Unit, Harga_Beli_Rata, dan Harga_Sekarang wajib angka >= 0.');
  }

  const kelasAset = String(payload.Kelas_Aset || inferAssetKelas_(jenis)).trim();
  const platform = String(payload.Platform || '').trim();
  const tipeCashflow = VALID_ASSET_CASHFLOW.indexOf(String(payload.Tipe_Cashflow || '').trim()) !== -1
    ? String(payload.Tipe_Cashflow).trim()
    : inferAssetCashflow_(jenis, kelasAset);
  const estYield = Math.max(0, roundMoney_(toNumber_(payload.Est_Yield_Bln_Net, 0)));
  const likuiditas = VALID_ASSET_LIKUIDITAS.indexOf(String(payload.Likuiditas || '').trim()) !== -1
    ? String(payload.Likuiditas).trim()
    : 'Menengah';
  const tglUpdate = normalizeDateInput_(payload.Tgl_Update) || todayStr_();

  const sheet = getSheet_(ss, SHEETS.ASSET.name);
  const id = genId_('AST');
  const targetRow = findFirstEmptyRowByColA_(sheet);

  // Tulis strictly A:G (H:K rumus HARAM disentuh)
  sheet.getRange(targetRow, 1, 1, SHEETS.ASSET.inputCols).setValues([[id, nama, jenis, unit, hBeli, hSk, statusNorm]]);
  sheet.getRange(targetRow, 5, 1, 2).setNumberFormat('#,##0');

  // Tulis kolom V2 L:Q jika sheet sudah memiliki >= 17 kolom
  if (sheet.getMaxColumns() >= SHEETS.ASSET.totalCols) {
    sheet.getRange(targetRow, 17).setNumberFormat('@');
    sheet.getRange(targetRow, 12, 1, 6).setValues([[kelasAset, platform, tipeCashflow, estYield, likuiditas, tglUpdate]]);
    sheet.getRange(targetRow, 15).setNumberFormat('#,##0');
  }
  SpreadsheetApp.flush();

  return { status: 'ok', message: 'Aset investasi berhasil ditambahkan.', data: stripRow_(readSingleAsset_(sheet, targetRow)) };
}

function handleUpdateAsset_(ss, payload) {
  const id = String(payload.ID_Aset || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Aset wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.ASSET.name);
  const target = readAssets_(ss).find(function (a) { return a.ID_Aset === id && String(a.Status || '').toUpperCase() !== 'DELETED'; });
  if (!target) return err_('NOT_FOUND', 'Aset investasi tidak ditemukan atau sudah dihapus.');

  const nama = (payload.Nama_Aset !== undefined) ? String(payload.Nama_Aset).trim() : target.Nama_Aset;
  const jenis = (payload.Jenis !== undefined) ? String(payload.Jenis).trim() : target.Jenis;
  const unit = (payload.Unit !== undefined && payload.Unit !== '') ? toNumber_(payload.Unit, NaN) : target.Unit;
  const hBeli = (payload.Harga_Beli_Rata !== undefined && payload.Harga_Beli_Rata !== '') ? toNumber_(payload.Harga_Beli_Rata, NaN) : target.Harga_Beli_Rata;
  const hSk = (payload.Harga_Sekarang !== undefined && payload.Harga_Sekarang !== '') ? toNumber_(payload.Harga_Sekarang, NaN) : target.Harga_Sekarang;
  const statusNorm = (payload.Status !== undefined) ? normalizeAssetStatusInput_(payload.Status) : (normalizeAssetStatusInput_(target.Status) || 'ACTIVE');

  if (!nama) return err_('VALIDATION', 'Nama_Aset tidak boleh kosong.');
  if (VALID_ASSET_JENIS.indexOf(jenis) === -1) return err_('VALIDATION', 'Jenis aset harus: ' + VALID_ASSET_JENIS.join(', '));
  if (!statusNorm || statusNorm === 'DELETED') return err_('VALIDATION', 'Status aset harus ACTIVE atau TERJUAL.');
  if (isNaN(unit) || unit < 0 || isNaN(hBeli) || hBeli < 0 || isNaN(hSk) || hSk < 0) {
    return err_('VALIDATION', 'Unit, Harga_Beli_Rata, dan Harga_Sekarang wajib angka >= 0.');
  }

  const kelasAset = (payload.Kelas_Aset !== undefined) ? String(payload.Kelas_Aset).trim() : (target.Kelas_Aset || inferAssetKelas_(jenis));
  const platform = (payload.Platform !== undefined) ? String(payload.Platform).trim() : (target.Platform || '');
  const tipeCashflow = (payload.Tipe_Cashflow !== undefined && VALID_ASSET_CASHFLOW.indexOf(String(payload.Tipe_Cashflow).trim()) !== -1)
    ? String(payload.Tipe_Cashflow).trim()
    : (target.Tipe_Cashflow || inferAssetCashflow_(jenis, kelasAset));
  const estYield = (payload.Est_Yield_Bln_Net !== undefined && payload.Est_Yield_Bln_Net !== '')
    ? Math.max(0, roundMoney_(toNumber_(payload.Est_Yield_Bln_Net, 0)))
    : (target.Est_Yield_Bln_Net || 0);
  const likuiditas = (payload.Likuiditas !== undefined && VALID_ASSET_LIKUIDITAS.indexOf(String(payload.Likuiditas).trim()) !== -1)
    ? String(payload.Likuiditas).trim()
    : (target.Likuiditas || 'Menengah');
  const tglUpdate = normalizeDateInput_(payload.Tgl_Update) || todayStr_();

  sheet.getRange(target._row, 1, 1, SHEETS.ASSET.inputCols).setValues([[id, nama, jenis, unit, hBeli, hSk, statusNorm]]);
  sheet.getRange(target._row, 5, 1, 2).setNumberFormat('#,##0');

  if (sheet.getMaxColumns() >= SHEETS.ASSET.totalCols) {
    sheet.getRange(target._row, 17).setNumberFormat('@');
    sheet.getRange(target._row, 12, 1, 6).setValues([[kelasAset, platform, tipeCashflow, estYield, likuiditas, tglUpdate]]);
    sheet.getRange(target._row, 15).setNumberFormat('#,##0');
  }
  SpreadsheetApp.flush();

  return { status: 'ok', message: 'Aset investasi berhasil diperbarui.', data: stripRow_(readSingleAsset_(sheet, target._row)) };
}

function handleUpdateInvestPrice_(ss, payload) {
  const id = String(payload.ID_Aset || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Aset wajib diisi.');

  const hSk = toPositiveNumber_(payload.Harga_Sekarang);
  if (!hSk) return err_('VALIDATION', 'Harga_Sekarang wajib lebih dari 0.');

  const sheet = getSheet_(ss, SHEETS.ASSET.name);
  const target = readAssets_(ss).find(function (a) { return a.ID_Aset === id && isAssetActive_(a); });
  if (!target) return err_('NOT_FOUND', 'Aset investasi tidak ditemukan atau sudah dihapus.');

  // Tulis strictly kolom F (Harga_Sekarang); opsional D (Unit), O (Yield), Q (Tgl_Update); H:K rumus HARAM disentuh
  sheet.getRange(target._row, 6).setValue(hSk).setNumberFormat('#,##0');
  if (payload.Unit !== undefined && payload.Unit !== '') {
    const u = toNumber_(payload.Unit, NaN);
    if (!isNaN(u) && u >= 0) sheet.getRange(target._row, 4).setValue(u);
  }
  if (sheet.getMaxColumns() >= SHEETS.ASSET.totalCols) {
    if (payload.Est_Yield_Bln_Net !== undefined && payload.Est_Yield_Bln_Net !== '') {
      sheet.getRange(target._row, 15).setValue(Math.max(0, roundMoney_(toNumber_(payload.Est_Yield_Bln_Net, 0)))).setNumberFormat('#,##0');
    }
    const tgl = normalizeDateInput_(payload.Tgl_Update) || todayStr_();
    sheet.getRange(target._row, 17).setNumberFormat('@').setValue(tgl);
  }
  SpreadsheetApp.flush();

  return {
    status: 'ok',
    message: 'Harga aset "' + target.Nama_Aset + '" berhasil diperbarui.',
    data: stripRow_(readSingleAsset_(sheet, target._row))
  };
}

function handleDeleteAsset_(ss, payload) {
  const id = String(payload.ID_Aset || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Aset wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.ASSET.name);
  const target = readAssets_(ss).find(function (a) { return a.ID_Aset === id && String(a.Status || '').toUpperCase() !== 'DELETED'; });
  if (!target) return err_('NOT_FOUND', 'Aset investasi tidak ditemukan atau sudah dihapus.');

  sheet.getRange(target._row, 7).setValue('DELETED');
  return { status: 'ok', message: 'Aset investasi berhasil dihapus (soft-delete).', data: { ID_Aset: id } };
}

// =====================================================================
// HANDLERS POST: DAFTAR LIABILITAS (V2.0)
// =====================================================================

function ensureLiabilitySheet_(ss) {
  let sh = ss.getSheetByName(SHEETS.LIAB.name);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.LIAB.name);
    sh.getRange(1, 1, 1, LIAB_HEADERS.length).setValues([LIAB_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function ensureSnapshotSheet_(ss) {
  let sh = ss.getSheetByName(SHEETS.SNAP.name);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.SNAP.name);
    sh.getRange(1, 1, 1, SNAP_HEADERS.length).setValues([SNAP_HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function handleSaveLiability_(ss, payload) {
  const sheet = ensureLiabilitySheet_(ss);
  const reqId = String(payload.ID_Liabilitas || '').trim();
  const existing = reqId
    ? readLiabilitiesSafe_(ss).find(function (l) { return l.ID_Liabilitas === reqId && String(l.Status || '').toUpperCase() !== 'DELETED'; })
    : null;

  const nama = (payload.Nama !== undefined) ? String(payload.Nama).trim() : (existing ? existing.Nama : '');
  const kategori = (payload.Kategori !== undefined) ? String(payload.Kategori).trim() : (existing ? existing.Kategori : 'Lainnya');
  const pokokAwal = (payload.Pokok_Awal !== undefined && payload.Pokok_Awal !== '') ? Math.max(0, roundMoney_(toNumber_(payload.Pokok_Awal, 0))) : (existing ? existing.Pokok_Awal : 0);
  const sisaPokok = (payload.Sisa_Pokok !== undefined && payload.Sisa_Pokok !== '') ? Math.max(0, roundMoney_(toNumber_(payload.Sisa_Pokok, 0))) : (existing ? existing.Sisa_Pokok : pokokAwal);
  const cicilanBulanan = (payload.Cicilan_Bulanan !== undefined && payload.Cicilan_Bulanan !== '') ? Math.max(0, roundMoney_(toNumber_(payload.Cicilan_Bulanan, 0))) : (existing ? existing.Cicilan_Bulanan : 0);
  const bungaPct = (payload.Bunga_Pct_Thn !== undefined && payload.Bunga_Pct_Thn !== '') ? Math.max(0, toNumber_(payload.Bunga_Pct_Thn, 0)) : (existing ? existing.Bunga_Pct_Thn : 0);
  const tenorSisa = (payload.Tenor_Sisa_Bln !== undefined && payload.Tenor_Sisa_Bln !== '') ? Math.max(0, Math.round(toNumber_(payload.Tenor_Sisa_Bln, 0))) : (existing ? existing.Tenor_Sisa_Bln : 0);
  const tglJatuhTempo = (payload.Tgl_Jatuh_Tempo !== undefined) ? String(payload.Tgl_Jatuh_Tempo).trim() : (existing ? existing.Tgl_Jatuh_Tempo : '');
  const idTagihanRutin = (payload.ID_Tagihan_Rutin !== undefined) ? String(payload.ID_Tagihan_Rutin).trim() : (existing ? existing.ID_Tagihan_Rutin : '');
  let status = String(payload.Status || (existing ? existing.Status : 'ACTIVE')).trim().toUpperCase();

  if (!nama) return err_('VALIDATION', 'Nama liabilitas wajib diisi.');
  if (VALID_LIAB_KATEGORI.indexOf(kategori) === -1) return err_('VALIDATION', 'Kategori harus: ' + VALID_LIAB_KATEGORI.join(', '));
  if (VALID_LIAB_STATUS.indexOf(status) === -1) status = 'ACTIVE';
  if (sisaPokok <= 0 && status === 'ACTIVE') status = 'LUNAS';

  const id = existing ? existing.ID_Liabilitas : (reqId || genId_('LIA'));
  const targetRow = existing ? existing._row : findFirstEmptyRowByColA_(sheet);
  const nowTs = nowTimestamp_();

  const row = [[id, nama, kategori, pokokAwal, sisaPokok, cicilanBulanan, bungaPct, tenorSisa, tglJatuhTempo, idTagihanRutin, status, nowTs]];
  sheet.getRange(targetRow, 9).setNumberFormat('@');
  sheet.getRange(targetRow, 1, 1, SHEETS.LIAB.totalCols).setValues(row);
  sheet.getRange(targetRow, 4, 1, 3).setNumberFormat('#,##0');
  SpreadsheetApp.flush();

  return {
    status: 'ok',
    message: existing ? 'Liabilitas berhasil diperbarui.' : 'Liabilitas berhasil ditambahkan.',
    data: stripRow_(liabilityFromRow_(row[0], targetRow))
  };
}

function handlePayLiability_(ss, payload, idBatch, confirmWarning) {
  const id = String(payload.ID_Liabilitas || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Liabilitas wajib diisi.');

  const sheet = ensureLiabilitySheet_(ss);
  const liab = readLiabilitiesSafe_(ss).find(function (l) { return l.ID_Liabilitas === id && String(l.Status || '').toUpperCase() === 'ACTIVE'; });
  if (!liab) return err_('NOT_FOUND', 'Liabilitas tidak ditemukan atau sudah lunas/dihapus.');

  const nominal = toPositiveNumber_(payload.Nominal || liab.Cicilan_Bulanan);
  if (!nominal) return err_('VALIDATION', 'Nominal pembayaran wajib lebih dari 0.');

  const tanggalStr = payload.Tanggal ? normalizeDateInput_(payload.Tanggal) : todayStr_();
  if (!tanggalStr) return err_('VALIDATION', 'Tanggal wajib berformat YYYY-MM-DD yang valid.');

  const idAkun = String(payload.ID_Akun || '').trim();
  if (!idAkun) return err_('VALIDATION', 'ID_Akun sumber pembayaran wajib diisi.');

  const pokokDibayar = (payload.Pokok_Dibayar !== undefined && payload.Pokok_Dibayar !== '')
    ? Math.max(0, roundMoney_(toNumber_(payload.Pokok_Dibayar, nominal)))
    : nominal;

  const catatan = String(payload.Catatan || ('Bayar Cicilan: ' + liab.Nama + ' [' + liab.ID_Liabilitas + ']')).trim();
  const txRes = handleCreateTx_(ss, {
    Tanggal: tanggalStr,
    Tipe: 'Expense',
    Kategori: String(payload.Kategori || 'Cicilan & Utang').trim(),
    ID_Akun: idAkun,
    Catatan: catatan,
    Nominal: nominal,
    No_Ref: String(payload.No_Ref || liab.ID_Liabilitas).trim()
  }, idBatch ? (idBatch + '_TX') : '', Boolean(confirmWarning), null);

  if (txRes.status !== 'ok') return txRes;
  if (txRes.data && txRes.data.already_deleted) {
    return {
      status: 'ok',
      message: 'Pembayaran liabilitas untuk batch ini sudah pernah dibatalkan (idempoten).',
      data: { liability: stripRow_(liab), transaction: null, idempotent: true, already_deleted: true }
    };
  }

  const newSisa = Math.max(0, roundMoney_(liab.Sisa_Pokok - pokokDibayar));
  const newTenor = Math.max(0, liab.Tenor_Sisa_Bln > 0 ? liab.Tenor_Sisa_Bln - 1 : 0);
  const newStatus = newSisa <= 0 ? 'LUNAS' : 'ACTIVE';
  const nowTs = nowTimestamp_();

  sheet.getRange(liab._row, 5).setValue(newSisa).setNumberFormat('#,##0');
  sheet.getRange(liab._row, 8).setValue(newTenor);
  sheet.getRange(liab._row, 11, 1, 2).setValues([[newStatus, nowTs]]);
  SpreadsheetApp.flush();

  const updated = Object.assign({}, stripRow_(liab), {
    Sisa_Pokok: newSisa,
    Tenor_Sisa_Bln: newTenor,
    Status: newStatus,
    Updated_At: nowTs
  });

  return {
    status: 'ok',
    message: newStatus === 'LUNAS'
      ? 'Pembayaran dicatat. Liabilitas "' + liab.Nama + '" kini LUNAS!'
      : 'Pembayaran cicilan "' + liab.Nama + '" berhasil dicatat.',
    data: {
      liability: updated,
      transaction: (txRes.data && txRes.data.transactions && txRes.data.transactions[0]) || null
    }
  };
}

function handleDeleteLiability_(ss, payload) {
  const id = String(payload.ID_Liabilitas || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Liabilitas wajib diisi.');

  const sheet = ensureLiabilitySheet_(ss);
  const target = readLiabilitiesSafe_(ss).find(function (l) { return l.ID_Liabilitas === id && String(l.Status || '').toUpperCase() !== 'DELETED'; });
  if (!target) return err_('NOT_FOUND', 'Liabilitas tidak ditemukan atau sudah dihapus.');

  sheet.getRange(target._row, 11, 1, 2).setValues([['DELETED', nowTimestamp_()]]);
  return { status: 'ok', message: 'Liabilitas berhasil dihapus (soft-delete).', data: { ID_Liabilitas: id } };
}

// =====================================================================
// HANDLERS POST: BUDGETING BULANAN
// =====================================================================

function handleUpsertBudget_(ss, payload) {
  const reqId = String(payload.ID_Budget || '').trim();
  const bulan = String(payload.Bulan_YYYY_MM || '').trim();
  const kategori = String(payload.Nama_Kategori || '').trim();
  const batas = toNumber_(payload.Batas_Budget, NaN);

  if (!isValidMonth_(bulan)) return err_('VALIDATION', 'Bulan_YYYY_MM wajib berformat YYYY-MM.');
  if (!kategori) return err_('VALIDATION', 'Nama_Kategori wajib diisi.');
  if (isNaN(batas) || batas < 0) return err_('VALIDATION', 'Batas_Budget wajib angka >= 0.');

  const sheet = getSheet_(ss, SHEETS.BUDGET.name);
  const all = readBudgets_(ss);

  let existing = null;
  if (reqId) {
    existing = all.find(function (b) { return b.ID_Budget === reqId && b.Status === 'ACTIVE'; });
  }
  if (!existing) {
    existing = all.find(function (b) {
      return b.Status === 'ACTIVE' &&
        b.Bulan_YYYY_MM === bulan &&
        b.Nama_Kategori.toLowerCase() === kategori.toLowerCase();
    });
  }

  let targetRow;
  let idFinal;
  if (existing) {
    targetRow = existing._row;
    idFinal = existing.ID_Budget;
  } else {
    targetRow = findFirstEmptyRowByColA_(sheet);
    idFinal = reqId || genId_('BDG');
  }

  sheet.getRange(targetRow, 2).setNumberFormat('@');
  sheet.getRange(targetRow, 1, 1, SHEETS.BUDGET.inputCols).setValues([[idFinal, bulan, kategori, batas, 'ACTIVE']]);
  sheet.getRange(targetRow, 4).setNumberFormat('#,##0');
  SpreadsheetApp.flush();

  return {
    status: 'ok',
    message: existing ? 'Budget bulanan berhasil diperbarui.' : 'Budget bulanan berhasil ditambahkan.',
    data: stripRow_(readSingleBudget_(sheet, targetRow))
  };
}

function handleCopyBudgetPrev_(ss, payload) {
  const bulanAsal = String(payload.Bulan_Asal || '').trim();
  const bulanTujuan = String(payload.Bulan_Tujuan || '').trim();
  const overwrite = payload.overwrite !== false;

  if (!isValidMonth_(bulanAsal) || !isValidMonth_(bulanTujuan)) {
    return err_('VALIDATION', 'Bulan_Asal dan Bulan_Tujuan wajib berformat YYYY-MM.');
  }
  if (bulanAsal === bulanTujuan) {
    return err_('VALIDATION', 'Bulan_Asal dan Bulan_Tujuan tidak boleh sama.');
  }

  const sheet = getSheet_(ss, SHEETS.BUDGET.name);
  const all = readBudgets_(ss);
  const sources = all.filter(function (b) {
    return b.Status === 'ACTIVE' && b.Bulan_YYYY_MM === bulanAsal;
  });

  if (sources.length === 0) {
    return err_('NOT_FOUND', 'Tidak ada anggaran aktif pada bulan asal ' + bulanAsal + '.');
  }

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const targetRowsWritten = [];

  sources.forEach(function (src) {
    const existing = all.find(function (b) {
      return b.Status === 'ACTIVE' &&
        b.Bulan_YYYY_MM === bulanTujuan &&
        b.Nama_Kategori.toLowerCase() === src.Nama_Kategori.toLowerCase();
    });

    if (existing) {
      if (!overwrite) {
        skippedCount++;
        return;
      }
      sheet.getRange(existing._row, 2).setNumberFormat('@');
      sheet.getRange(existing._row, 1, 1, SHEETS.BUDGET.inputCols).setValues([
        [existing.ID_Budget, bulanTujuan, src.Nama_Kategori, src.Batas_Budget, 'ACTIVE']
      ]);
      sheet.getRange(existing._row, 4).setNumberFormat('#,##0');
      existing.Batas_Budget = src.Batas_Budget;
      if (targetRowsWritten.indexOf(existing._row) === -1) targetRowsWritten.push(existing._row);
      updatedCount++;
    } else {
      const newRow = findFirstEmptyRowByColA_(sheet);
      const newId = genId_('BDG');
      sheet.getRange(newRow, 2).setNumberFormat('@');
      sheet.getRange(newRow, 1, 1, SHEETS.BUDGET.inputCols).setValues([
        [newId, bulanTujuan, src.Nama_Kategori, src.Batas_Budget, 'ACTIVE']
      ]);
      sheet.getRange(newRow, 4).setNumberFormat('#,##0');
      all.push({
        ID_Budget: newId,
        Bulan_YYYY_MM: bulanTujuan,
        Nama_Kategori: src.Nama_Kategori,
        Batas_Budget: src.Batas_Budget,
        Status: 'ACTIVE',
        _row: newRow
      });
      targetRowsWritten.push(newRow);
      createdCount++;
    }
  });

  SpreadsheetApp.flush();
  const savedBudgets = targetRowsWritten.map(function (r) {
    return stripRow_(readSingleBudget_(sheet, r));
  });

  return {
    status: 'ok',
    message: 'Budget ' + bulanAsal + ' berhasil disalin ke ' + bulanTujuan +
      ' (' + createdCount + ' baru, ' + updatedCount + ' diperbarui' +
      (skippedCount > 0 ? ', ' + skippedCount + ' dilewati' : '') + ').',
    data: {
      Bulan_Asal: bulanAsal,
      Bulan_Tujuan: bulanTujuan,
      created_count: createdCount,
      updated_count: updatedCount,
      skipped_count: skippedCount,
      budgets: savedBudgets
    }
  };
}

function handleDeleteBudget_(ss, payload) {
  const id = String(payload.ID_Budget || '').trim();
  if (!id) return err_('VALIDATION', 'ID_Budget wajib diisi.');

  const sheet = getSheet_(ss, SHEETS.BUDGET.name);
  const target = readBudgets_(ss).find(function (b) { return b.ID_Budget === id && b.Status === 'ACTIVE'; });
  if (!target) return err_('NOT_FOUND', 'Budget tidak ditemukan atau sudah dihapus.');

  sheet.getRange(target._row, 5).setValue('DELETED');
  return { status: 'ok', message: 'Budget berhasil dihapus (soft-delete).', data: { ID_Budget: id } };
}

// =====================================================================
// HANDLERS POST: PENGATURAN & PARSE_RECEIPT
// =====================================================================

function handleUpdateSettings_(ss, payload) {
  const RESERVED_KEYS = { action: true, token: true, id_batch: true, confirm_warning: true, updates: true };
  let rawUpdates = [];

  if (Array.isArray(payload.updates)) {
    rawUpdates = payload.updates;
  } else if (payload.Key !== undefined && String(payload.Key || '').trim() !== '') {
    rawUpdates = [{ Key: payload.Key, Value: payload.Value, Keterangan: payload.Keterangan }];
  } else {
    Object.keys(payload).forEach(function (k) {
      if (RESERVED_KEYS[k]) return;
      rawUpdates.push({ Key: k, Value: payload[k] });
    });
  }

  const updates = [];
  rawUpdates.forEach(function (item) {
    if (!item || typeof item !== 'object') return;
    const key = String(item.Key || '').trim();
    if (!key) return;
    if (BLOCKED_SETTING_KEYS[key.toUpperCase()]) return;
    updates.push({
      Key: key,
      Value: (item.Value === undefined || item.Value === null) ? '' : String(item.Value).trim(),
      Keterangan: (item.Keterangan !== undefined) ? String(item.Keterangan) : null
    });
  });

  if (updates.length === 0) {
    return err_('VALIDATION', 'Tidak ada data pengaturan valid untuk diperbarui.');
  }

  const sheet = getSheet_(ss, SHEETS.SETTINGS.name);
  const all = readSettingsRows_(sheet);
  const mergedSettings = buildSettingsMap_(all);
  let hasScoreUpdate = false;

  for (let i = 0; i < updates.length; i++) {
    const u = updates[i];
    if (u.Key === 'DEFAULT_BULAN_AKTIF' && !isValidMonth_(u.Value)) {
      return err_('VALIDATION', 'Nilai DEFAULT_BULAN_AKTIF wajib berformat YYYY-MM (contoh: 2026-08).');
    }
    if (u.Key === 'MODE_TAMPILAN') {
      const m = u.Value.toLowerCase();
      if (VALID_THEME_MODES.indexOf(m) === -1) {
        return err_('VALIDATION', 'Nilai MODE_TAMPILAN wajib: light, dark, atau auto.');
      }
      u.Value = m;
    }
    if (u.Key === 'TARGET_SKOR_WARNING' || u.Key === 'TARGET_SKOR_HEALTHY') {
      if (u.Value === '') {
        return err_('VALIDATION', u.Key + ' tidak boleh kosong.');
      }
      hasScoreUpdate = true;
      mergedSettings[u.Key] = u.Value;
    }
  }

  if (hasScoreUpdate) {
    const rawW = String(mergedSettings.TARGET_SKOR_WARNING !== undefined ? mergedSettings.TARGET_SKOR_WARNING : '').trim();
    const rawH = String(mergedSettings.TARGET_SKOR_HEALTHY !== undefined ? mergedSettings.TARGET_SKOR_HEALTHY : '').trim();
    const w = rawW === '' ? NaN : toNumber_(rawW, NaN);
    const h = rawH === '' ? NaN : toNumber_(rawH, NaN);
    if (isNaN(w) || isNaN(h)) {
      return err_('VALIDATION', 'TARGET_SKOR_WARNING dan TARGET_SKOR_HEALTHY wajib berupa angka.');
    }
    if (w < 0 || w > 100 || h < 0 || h > 100) {
      return err_('VALIDATION', 'Rentang target skor wajib 0–100.');
    }
    if (!(w < h)) {
      return err_('VALIDATION', 'TARGET_SKOR_WARNING harus lebih kecil dari TARGET_SKOR_HEALTHY.');
    }
  }

  const dashSheet = getSheet_(ss, SHEETS.DASH.name);
  const bulanCell = findBulanAktifCell_(dashSheet);
  let activeMonthChangedTo = '';

  updates.forEach(function (u) {
    const found = all.find(function (r) { return r.Key === u.Key; });
    if (found) {
      sheet.getRange(found._row, 2).setNumberFormat('@').setValue(u.Value);
      if (u.Keterangan !== null) sheet.getRange(found._row, 3).setValue(u.Keterangan);
      found.Value = u.Value;
    } else {
      const nextRow = findFirstEmptyRowByColA_(sheet);
      sheet.getRange(nextRow, 2).setNumberFormat('@');
      sheet.getRange(nextRow, 1, 1, SHEETS.SETTINGS.inputCols).setValues([[u.Key, u.Value, u.Keterangan || '']]);
      all.push({ Key: u.Key, Value: u.Value, Keterangan: u.Keterangan || '', _row: nextRow });
    }

    if (u.Key === 'DEFAULT_BULAN_AKTIF') {
      dashSheet.getRange(bulanCell.row, bulanCell.col).setNumberFormat('@').setValue(u.Value);
      activeMonthChangedTo = u.Value;
    }
  });

  SpreadsheetApp.flush();
  return {
    status: 'ok',
    message: 'Pengaturan berhasil diperbarui.',
    data: {
      pengaturan_app: readSettings_(ss),
      rekap_bulan_aktif: activeMonthChangedTo || normalizeMonth_(dashSheet.getRange(bulanCell.row, bulanCell.col).getValue())
    }
  };
}

function handleParseReceipt_(payload) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey || !String(apiKey).trim()) {
    return jsonResponse_(
      'error',
      'Fitur Scan Struk belum aktif karena GEMINI_API_KEY belum diatur di Script Properties. Silakan isi transaksi secara manual.',
      null,
      'AI_NOT_CONFIGURED'
    );
  }

  let base64 = String(payload.image_base64 || '').trim();
  const mimeType = String(payload.mime_type || 'image/jpeg').trim();
  if (!base64) {
    return jsonResponse_('error', 'image_base64 wajib diisi.', null, 'VALIDATION');
  }
  const commaIdx = base64.indexOf(',');
  if (commaIdx !== -1 && base64.slice(0, commaIdx).indexOf('base64') !== -1) {
    base64 = base64.slice(commaIdx + 1);
  }

  const model = PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || 'gemini-2.5-flash';
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey.trim());

  const promptText = [
    'Ekstrak informasi struk belanja/bukti transfer berikut ke JSON valid TANPA markdown.',
    'Gunakan struktur persis:',
    '{"Tanggal":"YYYY-MM-DD","Tipe":"Expense atau Income","Kategori":"Uang Pribadi|Kebutuhan Rumah Tangga|Hiburan & Gaya Hidup|Makan & Minum|Transportasi|Transfer|Lainnya","Nominal":0,"Catatan":"ringkasan singkat merchant/item","No_Ref":"nomor referensi jika ada atau kosong","confidence":"high|medium|low"}',
    'Pastikan Nominal berupa angka bulat IDR tanpa titik/koma. Jika tanggal tidak terbaca gunakan "".'
  ].join('\n');

  const reqBody = {
    contents: [{
      parts: [
        { text: promptText },
        { inline_data: { mime_type: mimeType, data: base64 } }
      ]
    }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.1
    }
  };

  const res = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(reqBody),
    muteHttpExceptions: true
  });

  const code = res.getResponseCode();
  const bodyText = res.getContentText();
  if (code < 200 || code >= 300) {
    return jsonResponse_('error', 'Gagal memanggil API Gemini (HTTP ' + code + '). Periksa GEMINI_API_KEY / kuota / GEMINI_MODEL.', null, 'SERVER_ERROR');
  }

  const parsedResp = JSON.parse(bodyText);
  const parts = (((parsedResp.candidates || [])[0] || {}).content || {}).parts;
  const textOut = (parts && parts[0] && parts[0].text) ? parts[0].text : '{}';
  const cleaned = textOut.replace(/```json/gi, '').replace(/```/g, '').trim();
  const receipt = JSON.parse(cleaned);

  return jsonResponse_('ok', 'Struk berhasil dipindai. Silakan periksa sebelum menyimpan.', {
    Tanggal: isValidDate_(receipt.Tanggal) ? receipt.Tanggal : todayStr_(),
    Tipe: normalizeTxTipe_(receipt.Tipe) || 'Expense',
    Kategori: String(receipt.Kategori || 'Kebutuhan Rumah Tangga').trim(),
    Nominal: Math.max(0, Math.round(toNumber_(receipt.Nominal, 0))),
    Catatan: String(receipt.Catatan || '').trim(),
    No_Ref: String(receipt.No_Ref || '').trim(),
    confidence: String(receipt.confidence || 'medium')
  });
}

// =====================================================================
// READER HELPERS
// =====================================================================

function readMasterAkun_(ss) {
  const sheet = getSheet_(ss, SHEETS.AKUN.name);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.AKUN.totalCols).getValues();
  const pctFmts = sheet.getRange(2, 7, lastRow - 1, 1).getNumberFormats();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push(accountFromRow_(r, pctFmts[i][0], i + 2));
  }
  return out;
}

function readSingleAccount_(sheet, rowNum) {
  const r = sheet.getRange(rowNum, 1, 1, SHEETS.AKUN.totalCols).getValues()[0];
  const pctFmt = sheet.getRange(rowNum, 7).getNumberFormat();
  return accountFromRow_(r, pctFmt, rowNum);
}

function accountFromRow_(r, pctFmt, rowNum) {
  return {
    ID_Akun: String(r[0] || '').trim(),
    Nama_Akun: String(r[1] || '').trim(),
    Tipe: String(r[2] || '').trim(),
    Saldo_Awal: toNumber_(r[3], 0),
    Status: String(r[4] || '').trim(),
    Saldo_Saat_Ini: toNumber_(r[5], toNumber_(r[3], 0)),
    Porsi_Pct: normalizePctByFormat_(r[6], pctFmt),
    _row: rowNum
  };
}

function readMasterKategori_(ss) {
  const sheet = getSheet_(ss, SHEETS.KATEGORI.name);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.KATEGORI.totalCols).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push({
      ID_Kategori: String(r[0] || '').trim(),
      Nama_Kategori: String(r[1] || '').trim(),
      Jenis: String(r[2] || '').trim(),
      Warna_Hex: String(r[3] || '#64748B').trim(),
      Ikon_Huruf: String(r[4] || String(r[1] || '?').charAt(0)).trim(),
      Status: String(r[5] || '').trim()
    });
  }
  return out;
}

function readAllTx_(ss) {
  const sheet = getSheet_(ss, SHEETS.TX.name);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.TX.totalCols).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push(txFromRow_(r, i + 2));
  }
  return out;
}

function txFromRow_(r, rowNum) {
  return {
    ID_Transaksi: String(r[0] || '').trim(),
    Tanggal: formatDateCell_(r[1]),
    Tipe: String(r[2] || '').trim(),
    Kategori: String(r[3] || '').trim(),
    ID_Akun: String(r[4] || '').trim(),
    Catatan: String(r[5] || '').trim(),
    Nominal: toNumber_(r[6], 0),
    Transfer_Group_ID: String(r[7] || '').trim(),
    ID_Batch: String(r[8] || '').trim(),
    No_Ref: String(r[9] || '').trim(),
    Status: String(r[10] || '').trim(),
    Updated_At: formatTsCell_(r[11]),
    _row: rowNum
  };
}

function readGoals_(ss) {
  const sheet = getSheet_(ss, SHEETS.GOAL.name);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.GOAL.totalCols).getValues();
  const pctFmts = sheet.getRange(2, 8, lastRow - 1, 1).getNumberFormats();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push(goalFromRow_(r, pctFmts[i][0], i + 2));
  }
  return out;
}

function readSingleGoal_(sheet, rowNum) {
  const r = sheet.getRange(rowNum, 1, 1, SHEETS.GOAL.totalCols).getValues()[0];
  const pctFmt = sheet.getRange(rowNum, 8).getNumberFormat();
  return goalFromRow_(r, pctFmt, rowNum);
}

function goalFromRow_(r, pctFmt, rowNum) {
  return {
    ID_Goal: String(r[0] || '').trim(),
    Nama_Goal: String(r[1] || '').trim(),
    Nominal_Target: toNumber_(r[2], 0),
    Tenggat_Bulan_Tahun: normalizeMonth_(r[3]),
    ID_Akun_Terkait: String(r[4] || '').trim(),
    Status: String(r[5] || '').trim(),
    Nominal_Terkumpul: toNumber_(r[6], 0),
    Progres_Pct: normalizePctByFormat_(r[7], pctFmt),
    _row: rowNum
  };
}

function readGoalLogs_(ss) {
  const sheet = getSheet_(ss, SHEETS.GOAL_LOG.name);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.GOAL_LOG.totalCols).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push(goalLogFromRow_(r, i + 2));
  }
  return out;
}

function goalLogFromRow_(r, rowNum) {
  return {
    ID_Mutasi: String(r[0] || '').trim(),
    ID_Goal: String(r[1] || '').trim(),
    Arah: String(r[2] || '').trim(),
    Nominal: toNumber_(r[3], 0),
    Tanggal: formatDateCell_(r[4]),
    Ikut_Mutasi_Akun: String(r[5] || '').trim(),
    ID_Transaksi_Terkait: String(r[6] || '').trim(),
    Catatan: String(r[7] || '').trim(),
    Status: String(r[8] || '').trim(),
    ID_Batch: String(r[9] || '').trim(),
    _row: rowNum
  };
}

function readBills_(ss) {
  const sheet = getSheet_(ss, SHEETS.BILL.name);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.BILL.totalCols).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push(billFromRow_(r, i + 2));
  }
  return out;
}

function readSingleBill_(sheet, rowNum) {
  const r = sheet.getRange(rowNum, 1, 1, SHEETS.BILL.totalCols).getValues()[0];
  return billFromRow_(r, rowNum);
}

function billFromRow_(r, rowNum) {
  let dueVal = '';
  if (r[4] instanceof Date) {
    dueVal = formatDateCell_(r[4]);
  } else if (typeof r[4] === 'number' && r[4] >= 1 && r[4] <= 31) {
    dueVal = dayToWitaDateStr_(Math.round(r[4]), todayStr_().slice(0, 7));
  } else {
    const s = String(r[4] || '').trim();
    if (/^\d{1,2}$/.test(s)) {
      const d = parseInt(s, 10);
      dueVal = (d >= 1 && d <= 31) ? dayToWitaDateStr_(d, todayStr_().slice(0, 7)) : s;
    } else {
      dueVal = s;
    }
  }

  return {
    ID_Tagihan: String(r[0] || '').trim(),
    Nama_Tagihan: String(r[1] || '').trim(),
    Jenis: String(r[2] || '').trim(),
    Nominal: toNumber_(r[3], 0),
    Tgl_Jatuh_Tempo: dueVal,
    Frekuensi: String(r[5] || '').trim(),
    Status_Bayar: String(r[6] || 'Pending').trim(),
    ID_Akun_Default: String(r[7] || '').trim(),
    Periode_Terakhir_Bayar: normalizeMonth_(r[8]),
    Status: String(r[9] || '').trim(),
    ID_Transaksi_Terakhir: String(r[10] || '').trim(),
    Sisa_Hari: toNullableNumber_(r[11]),
    _row: rowNum
  };
}

function readAssets_(ss) {
  const sheet = getSheet_(ss, SHEETS.ASSET.name);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const colsToRead = Math.min(sheet.getMaxColumns(), SHEETS.ASSET.totalCols);
  const rows = sheet.getRange(2, 1, lastRow - 1, colsToRead).getValues();
  const pctFmts = sheet.getRange(2, 11, lastRow - 1, 1).getNumberFormats();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push(assetFromRow_(r, pctFmts[i][0], i + 2));
  }
  return out;
}

function readSingleAsset_(sheet, rowNum) {
  const colsToRead = Math.min(sheet.getMaxColumns(), SHEETS.ASSET.totalCols);
  const r = sheet.getRange(rowNum, 1, 1, colsToRead).getValues()[0];
  const pctFmt = sheet.getRange(rowNum, 11).getNumberFormat();
  return assetFromRow_(r, pctFmt, rowNum);
}

function assetFromRow_(r, pctFmt, rowNum) {
  const jenis = String(r[2] || '').trim();
  const unit = toNumber_(r[3], 0);
  const hBeli = toNumber_(r[4], 0);
  const hSk = toNumber_(r[5], 0);
  const nilaiRaw = toNumber_(r[7], NaN);
  const modalRaw = toNumber_(r[8], NaN);
  const nilai = isNaN(nilaiRaw) ? roundMoney_(unit * hSk) : nilaiRaw;
  const modal = isNaN(modalRaw) ? roundMoney_(unit * hBeli) : modalRaw;
  const gainRaw = toNumber_(r[9], NaN);
  const gain = isNaN(gainRaw) ? roundMoney_(nilai - modal) : gainRaw;
  const kelas = String(r[11] || '').trim() || inferAssetKelas_(jenis);
  const cashflow = String(r[13] || '').trim() || inferAssetCashflow_(jenis, kelas);

  return {
    ID_Aset: String(r[0] || '').trim(),
    Nama_Aset: String(r[1] || '').trim(),
    Jenis: jenis,
    Unit: unit,
    Harga_Beli_Rata: hBeli,
    Harga_Sekarang: hSk,
    Status: String(r[6] || 'ACTIVE').trim(),
    Nilai_Saat_Ini: nilai,
    Modal_Beli: modal,
    Gain_Loss: gain,
    Gain_Loss_Pct: normalizePctByFormat_(r[10], pctFmt),
    Kelas_Aset: kelas,
    Platform: String(r[12] || '').trim(),
    Tipe_Cashflow: VALID_ASSET_CASHFLOW.indexOf(cashflow) !== -1 ? cashflow : inferAssetCashflow_(jenis, kelas),
    Est_Yield_Bln_Net: Math.max(0, roundMoney_(toNumber_(r[14], 0))),
    Likuiditas: String(r[15] || '').trim() || 'Menengah',
    Tgl_Update: formatDateCell_(r[16]) || '',
    _row: rowNum
  };
}

function readLiabilitiesSafe_(ss) {
  const sheet = ss.getSheetByName(SHEETS.LIAB.name);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.LIAB.totalCols).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push(liabilityFromRow_(r, i + 2));
  }
  return out;
}

function liabilityFromRow_(r, rowNum) {
  return {
    ID_Liabilitas: String(r[0] || '').trim(),
    Nama: String(r[1] || '').trim(),
    Kategori: String(r[2] || 'Lainnya').trim(),
    Pokok_Awal: Math.max(0, toNumber_(r[3], 0)),
    Sisa_Pokok: Math.max(0, toNumber_(r[4], 0)),
    Cicilan_Bulanan: Math.max(0, toNumber_(r[5], 0)),
    Bunga_Pct_Thn: Math.max(0, toNumber_(r[6], 0)),
    Tenor_Sisa_Bln: Math.max(0, Math.round(toNumber_(r[7], 0))),
    Tgl_Jatuh_Tempo: String(r[8] || '').trim(),
    ID_Tagihan_Rutin: String(r[9] || '').trim(),
    Status: String(r[10] || 'ACTIVE').trim().toUpperCase(),
    Updated_At: formatTsCell_(r[11]),
    _row: rowNum
  };
}

function readSnapshotsSafe_(ss) {
  const sheet = ss.getSheetByName(SHEETS.SNAP.name);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.SNAP.totalCols).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const periode = normalizeMonth_(r[0]);
    if (!periode) continue;
    out.push({
      Periode: periode,
      Tgl_Rekam: formatDateCell_(r[1]),
      Kas_Cair: toNumber_(r[2], 0),
      Invest_Yield: toNumber_(r[3], 0),
      Invest_NonYield: toNumber_(r[4], 0),
      Liab_CC: toNumber_(r[5], 0),
      Liab_Cicilan: toNumber_(r[6], 0),
      Total_Aset: toNumber_(r[7], 0),
      Total_Liabilitas: toNumber_(r[8], 0),
      Net_Worth: toNumber_(r[9], 0),
      Income_Aktif: toNumber_(r[10], 0),
      Income_Pasif: toNumber_(r[11], 0),
      Expense_Rutin: toNumber_(r[12], 0),
      DTA_Pct: toNullableNumber_(r[13]),
      FF_Ratio_Pct: toNumber_(r[14], 0),
      _row: i + 2
    });
  }
  return out;
}

function readBudgets_(ss) {
  const sheet = getSheet_(ss, SHEETS.BUDGET.name);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.BUDGET.totalCols).getValues();
  const pctFmts = sheet.getRange(2, 8, lastRow - 1, 1).getNumberFormats();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!String(r[0] || '').trim()) continue;
    out.push(budgetFromRow_(r, pctFmts[i][0], i + 2));
  }
  return out;
}

function readSingleBudget_(sheet, rowNum) {
  const r = sheet.getRange(rowNum, 1, 1, SHEETS.BUDGET.totalCols).getValues()[0];
  const pctFmt = sheet.getRange(rowNum, 8).getNumberFormat();
  return budgetFromRow_(r, pctFmt, rowNum);
}

function budgetFromRow_(r, pctFmt, rowNum) {
  return {
    ID_Budget: String(r[0] || '').trim(),
    Bulan_YYYY_MM: normalizeMonth_(r[1]),
    Nama_Kategori: String(r[2] || '').trim(),
    Batas_Budget: toNumber_(r[3], 0),
    Status: String(r[4] || '').trim(),
    Realisasi: toNumber_(r[5], 0),
    Sisa: toNumber_(r[6], 0),
    Persen_Pakai: normalizePctByFormat_(r[7], pctFmt),
    _row: rowNum
  };
}

function readSettingsRows_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const rows = sheet.getRange(2, 1, lastRow - 1, SHEETS.SETTINGS.totalCols).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const key = String(rows[i][0] || '').trim();
    if (!key) continue;
    out.push({
      Key: key,
      Value: String(rows[i][1] !== undefined && rows[i][1] !== null ? rows[i][1] : ''),
      Keterangan: String(rows[i][2] || ''),
      _row: i + 2
    });
  }
  return out;
}

function readSettings_(ss) {
  const sheet = getSheet_(ss, SHEETS.SETTINGS.name);
  return readSettingsRows_(sheet).map(function (r) {
    return { Key: r.Key, Value: r.Value, Keterangan: r.Keterangan };
  });
}

// =====================================================================
// RUMUS KANONIS NERACA & ANTI-DOUBLE-COUNT (V2.0)
// =====================================================================

function computeBalanceSheetSummary_(masterAkun, portofolio, liabilitas, allTx, bulanAktif) {
  let kasCair = 0;
  let ccNegSum = 0;
  masterAkun.filter(isActive_).forEach(function (a) {
    if (a.Tipe === 'Kartu Kredit') {
      if (a.Saldo_Saat_Ini < 0) ccNegSum += Math.abs(a.Saldo_Saat_Ini);
    } else {
      kasCair += a.Saldo_Saat_Ini;
    }
  });

  let investYield = 0;
  let investNonYield = 0;
  let totalEstYieldBln = 0;
  portofolio.filter(isAssetActive_).forEach(function (p) {
    const val = toNumber_(p.Nilai_Saat_Ini, 0);
    const cf = p.Tipe_Cashflow || inferAssetCashflow_(p.Jenis, p.Kelas_Aset);
    if (cf === 'Non-Yield') {
      investNonYield += val;
    } else {
      investYield += val;
    }
    totalEstYieldBln += Math.max(0, toNumber_(p.Est_Yield_Bln_Net, 0));
  });

  let liabCicilan = 0;
  let totalCicilanBln = 0;
  liabilitas.forEach(function (l) {
    if (String(l.Status || '').toUpperCase() === 'ACTIVE') {
      liabCicilan += Math.max(0, toNumber_(l.Sisa_Pokok, 0));
      totalCicilanBln += Math.max(0, toNumber_(l.Cicilan_Bulanan, 0));
    }
  });

  // DILARANG menjumlahkan Tagihan_Rutin (Pending) ke Total_Liabilitas
  const totalAset = roundMoney_(kasCair + investYield + investNonYield);
  const totalLiabilitas = roundMoney_(ccNegSum + liabCicilan);
  const netWorth = roundMoney_(totalAset - totalLiabilitas);

  let incomeAktif = 0;
  let expenseRutin = 0;
  allTx.filter(isActive_).forEach(function (tx) {
    if (tx.Tanggal.slice(0, 7) !== bulanAktif) return;
    if (isExcludedFromCashflow_(tx)) return;
    if (tx.Tipe === 'Income') incomeAktif += tx.Nominal;
    if (tx.Tipe === 'Expense') expenseRutin += tx.Nominal;
  });

  const incomePasif = roundMoney_(totalEstYieldBln);
  const totalIncome = roundMoney_(incomeAktif + incomePasif);
  const expenseTotal = roundMoney_(expenseRutin);
  const surplus = roundMoney_(totalIncome - expenseTotal);

  const dtaPct = totalAset > 0 ? round1_((totalLiabilitas / totalAset) * 100) : null;
  const dsrPct = incomeAktif > 0 ? round1_((totalCicilanBln / incomeAktif) * 100) : null;
  const runwayBln = expenseTotal > 0 ? Math.round((kasCair / expenseTotal) * 100) / 100 : null;
  const savingsRatePct = totalIncome > 0 ? round1_((surplus / totalIncome) * 100) : null;
  const ffRatioPct = expenseTotal > 0 ? Math.round((incomePasif / expenseTotal) * 10000) / 100 : 0;

  return {
    Periode: bulanAktif,
    Kas_Cair: roundMoney_(kasCair),
    Invest_Yield: roundMoney_(investYield),
    Invest_NonYield: roundMoney_(investNonYield),
    Liab_CC: roundMoney_(ccNegSum),
    Liab_Cicilan: roundMoney_(liabCicilan),
    Total_Aset: totalAset,
    Total_Liabilitas: totalLiabilitas,
    Net_Worth: netWorth,
    Total_Cicilan_Bulanan: roundMoney_(totalCicilanBln),
    Income_Aktif: roundMoney_(incomeAktif),
    Income_Pasif: incomePasif,
    Total_Income: totalIncome,
    Expense_Rutin: expenseTotal,
    Surplus: surplus,
    DTA_Pct: dtaPct,
    DSR_Pct: dsrPct,
    Runway_Bln: runwayBln,
    Savings_Rate_Pct: savingsRatePct,
    FF_Ratio_Pct: ffRatioPct
  };
}

// =====================================================================
// PARSER DINAMIS REKAP_DASHBOARD
// =====================================================================

function findBulanAktifCell_(dashSheet) {
  const dataRange = dashSheet.getDataRange();
  const vals = dataRange.getValues();
  for (let r = 0; r < vals.length; r++) {
    for (let c = 0; c < vals[r].length - 1; c++) {
      if (String(vals[r][c] || '').trim() === 'Bulan_Aktif') {
        return { row: r + 1, col: c + 2 };
      }
    }
  }
  return { row: 2, col: 2 };
}

function parseRekapDashboard_(dashSheet) {
  const range = dashSheet.getDataRange();
  const vals = range.getValues();
  const fmts = range.getNumberFormats();

  let bulanAktif = '';
  let bulanLalu = '';
  const kpiRaw = {};
  let kpiHasError = false;

  const kpiKeyMap = {};
  KPI_LABEL_KEYS.forEach(function (k) { kpiKeyMap[k.toLowerCase()] = k; });

  for (let r = 0; r < vals.length; r++) {
    for (let c = 0; c < vals[r].length - 1; c++) {
      const lbl = String(vals[r][c] || '').trim();
      if (!lbl) continue;
      const lblLow = lbl.toLowerCase();

      if (lblLow === 'bulan_aktif') {
        bulanAktif = normalizeMonth_(vals[r][c + 1]);
      } else if (lblLow === 'bulan_lalu') {
        bulanLalu = normalizeMonth_(vals[r][c + 1]);
      } else if (kpiKeyMap[lblLow]) {
        const canonical = kpiKeyMap[lblLow];
        const cellVal = vals[r][c + 1];
        const cellFmt = fmts[r][c + 1];
        if (isFormulaError_(cellVal)) {
          kpiHasError = true;
        }
        kpiRaw[canonical] = { val: cellVal, fmt: cellFmt };
      }
    }
  }

  const allKpiFound = KPI_LABEL_KEYS.every(function (k) { return kpiRaw.hasOwnProperty(k); });
  let kpi = null;
  if (allKpiFound && !kpiHasError) {
    kpi = {
      Total_Saldo_Non_Utang: roundMoney_(toNumber_(kpiRaw.Total_Saldo_Non_Utang.val, 0)) || 0,
      Total_Kewajiban_CC: roundMoney_(toNumber_(kpiRaw.Total_Kewajiban_CC.val, 0)) || 0,
      Total_Nilai_Investasi: roundMoney_(toNumber_(kpiRaw.Total_Nilai_Investasi.val, 0)) || 0,
      Nilai_Kekayaan: roundMoney_(toNumber_(kpiRaw.Nilai_Kekayaan.val, 0)) || 0,
      Pemasukan_Bulan_Ini: roundMoney_(toNumber_(kpiRaw.Pemasukan_Bulan_Ini.val, 0)) || 0,
      Pengeluaran_Bulan_Ini: roundMoney_(toNumber_(kpiRaw.Pengeluaran_Bulan_Ini.val, 0)) || 0,
      Surplus_Bulan_Ini: roundMoney_(toNumber_(kpiRaw.Surplus_Bulan_Ini.val, 0)) || 0,
      Rasio_Tabungan_Pct: normalizePctByFormat_(kpiRaw.Rasio_Tabungan_Pct.val, kpiRaw.Rasio_Tabungan_Pct.fmt),
      Pemasukan_Bulan_Lalu: roundMoney_(toNumber_(kpiRaw.Pemasukan_Bulan_Lalu.val, 0)) || 0,
      Pengeluaran_Bulan_Lalu: roundMoney_(toNumber_(kpiRaw.Pengeluaran_Bulan_Lalu.val, 0)) || 0,
      Rasio_Tabungan_Bulan_Lalu_Pct: normalizePctByFormat_(kpiRaw.Rasio_Tabungan_Bulan_Lalu_Pct.val, kpiRaw.Rasio_Tabungan_Bulan_Lalu_Pct.fmt),
      Delta_Pengeluaran_Pct: normalizePctByFormat_(kpiRaw.Delta_Pengeluaran_Pct.val, kpiRaw.Delta_Pengeluaran_Pct.fmt),
      Delta_Pemasukan_Pct: normalizePctByFormat_(kpiRaw.Delta_Pemasukan_Pct.val, kpiRaw.Delta_Pemasukan_Pct.fmt),
      Delta_Rasio_Tabungan_Poin: normalizePctByFormat_(kpiRaw.Delta_Rasio_Tabungan_Poin.val, kpiRaw.Delta_Rasio_Tabungan_Poin.fmt),
      Total_Tagihan_CC_Pending: roundMoney_(toNumber_(kpiRaw.Total_Tagihan_CC_Pending.val, 0)) || 0,
      Total_Tagihan_Rutin_Pending: roundMoney_(toNumber_(kpiRaw.Total_Tagihan_Rutin_Pending.val, 0)) || 0,
      Total_Tagihan_Pending: roundMoney_(toNumber_(kpiRaw.Total_Tagihan_Pending.val, 0)) || 0,
      Jumlah_Transaksi_Bulan_Ini: Math.round(toNumber_(kpiRaw.Jumlah_Transaksi_Bulan_Ini.val, 0)) || 0,
      Skor_Kesehatan: Math.round(toNumber_(kpiRaw.Skor_Kesehatan.val, 0)) || 0,
      Label_Status_Keuangan: String(kpiRaw.Label_Status_Keuangan.val || 'Healthy').trim()
    };
  }

  let kategoriValid = false;
  let kategoriList = [];
  for (let r = 0; r < vals.length; r++) {
    let colKat = -1, colReal = -1, colPorsi = -1;
    for (let c = 0; c < vals[r].length; c++) {
      const h = String(vals[r][c] || '').trim().toLowerCase();
      if (h === 'kategori') colKat = c;
      else if (h.indexOf('realisasi') !== -1) colReal = c;
      else if (h.indexOf('porsi') !== -1) colPorsi = c;
    }
    if (colKat !== -1 && colReal !== -1 && colPorsi !== -1) {
      let hasErr = false;
      const rows = [];
      for (let rr = r + 1; rr < vals.length; rr++) {
        const namaKat = String(vals[rr][colKat] || '').trim();
        if (!namaKat) break;
        const nLow = namaKat.toLowerCase();
        if (nLow === 'total' || nLow === 'bulan' || nLow === 'metrik') break;

        const vReal = vals[rr][colReal];
        const vPorsi = vals[rr][colPorsi];
        if (isFormulaError_(vReal) || isFormulaError_(vPorsi)) {
          hasErr = true;
          break;
        }
        const nominal = roundMoney_(toNumber_(vReal, 0)) || 0;
        const pct = normalizePctByFormat_(vPorsi, fmts[rr][colPorsi]);
        if (nominal > 0) {
          rows.push({
            Kategori: namaKat,
            Nominal: nominal,
            Persen_Pct: pct
          });
        }
      }
      if (!hasErr) {
        kategoriValid = true;
        kategoriList = rows.sort(function (a, b) { return b.Nominal - a.Nominal; });
      }
      break;
    }
  }

  let trenValid = false;
  let trenList = [];
  for (let r = 0; r < vals.length; r++) {
    let colBulan = -1, colInc = -1, colExp = -1, colNet = -1;
    for (let c = 0; c < vals[r].length; c++) {
      const h = String(vals[r][c] || '').trim().toLowerCase();
      if (h === 'bulan') colBulan = c;
      else if (h === 'pemasukan') colInc = c;
      else if (h === 'pengeluaran') colExp = c;
      else if (h === 'net') colNet = c;
    }
    if (colBulan !== -1 && colInc !== -1 && colExp !== -1 && colNet !== -1) {
      let hasErr = false;
      const rows = [];
      for (let rr = r + 1; rr < vals.length; rr++) {
        const rawBulan = vals[rr][colBulan];
        if (rawBulan === '' || rawBulan === null || rawBulan === undefined) break;
        const m = normalizeMonth_(rawBulan);
        if (!isValidMonth_(m)) break;

        const vInc = vals[rr][colInc];
        const vExp = vals[rr][colExp];
        const vNet = vals[rr][colNet];
        if (isFormulaError_(vInc) || isFormulaError_(vExp) || isFormulaError_(vNet)) {
          hasErr = true;
          break;
        }
        rows.push({
          Bulan: m,
          Label: formatMonthLabel_(m),
          Pemasukan: Number(roundMoney_(toNumber_(vInc, 0))) || 0,
          Pengeluaran: Number(roundMoney_(toNumber_(vExp, 0))) || 0,
          Net: Number(roundMoney_(toNumber_(vNet, 0))) || 0
        });
      }
      if (!hasErr && rows.length > 0) {
        trenValid = true;
        trenList = rows;
      }
      break;
    }
  }

  return {
    bulanAktif: bulanAktif,
    bulanLalu: bulanLalu,
    kpiValid: Boolean(kpi),
    kpi: kpi,
    kategoriValid: kategoriValid,
    kategori: kategoriList,
    trenValid: trenValid,
    tren: trenList
  };
}

// =====================================================================
// FALLBACK KPI & ANALYTICS HELPERS
// =====================================================================

function computeDashboardKpi_(masterAkun, allTx, tagihanRutin, portofolio, bulanAktif, bulanLalu, settingsMap) {
  const prevBulan = isValidMonth_(bulanLalu) ? bulanLalu : shiftMonth_(bulanAktif, -1);

  let saldoNonUtang = 0;
  let kewajibanCc = 0;
  masterAkun.filter(isActive_).forEach(function (a) {
    if (a.Tipe === 'Kartu Kredit') kewajibanCc += a.Saldo_Saat_Ini;
    else saldoNonUtang += a.Saldo_Saat_Ini;
  });

  let nilaiInvestasi = 0;
  portofolio.filter(isAssetActive_).forEach(function (p) {
    nilaiInvestasi += p.Nilai_Saat_Ini;
  });

  const nilaiKekayaan = roundMoney_(saldoNonUtang + kewajibanCc + nilaiInvestasi) || 0;

  let incNow = 0, expNow = 0, txCountNow = 0;
  let incPrev = 0, expPrev = 0;
  allTx.filter(isActive_).forEach(function (tx) {
    const m = tx.Tanggal.slice(0, 7);
    if (m === bulanAktif) {
      txCountNow++;
      if (!isExcludedFromCashflow_(tx)) {
        if (tx.Tipe === 'Income') incNow += tx.Nominal;
        if (tx.Tipe === 'Expense') expNow += tx.Nominal;
      }
    } else if (m === prevBulan && !isExcludedFromCashflow_(tx)) {
      if (tx.Tipe === 'Income') incPrev += tx.Nominal;
      if (tx.Tipe === 'Expense') expPrev += tx.Nominal;
    }
  });

  const surplusNow = roundMoney_(incNow - expNow) || 0;
  const rasioNow = incNow > 0 ? round1_((surplusNow / incNow) * 100) : 0;
  const rasioPrev = incPrev > 0 ? round1_(((incPrev - expPrev) / incPrev) * 100) : 0;

  let ccPending = 0, rutinPending = 0;
  tagihanRutin.filter(isActive_).forEach(function (b) {
    if (b.Status_Bayar === 'Pending') {
      if (b.Jenis === 'CC_PayLater') ccPending += b.Nominal;
      else rutinPending += b.Nominal;
    }
  });

  const skor = computeHealthScore_(rasioNow);
  const thrHealthy = toNumber_(settingsMap.TARGET_SKOR_HEALTHY, 85);
  const thrWarning = toNumber_(settingsMap.TARGET_SKOR_WARNING, 60);
  const label = skor >= thrHealthy ? 'Healthy' : (skor >= thrWarning ? 'Warning' : 'Critical');

  return {
    Total_Saldo_Non_Utang: roundMoney_(saldoNonUtang) || 0,
    Total_Kewajiban_CC: roundMoney_(kewajibanCc) || 0,
    Total_Nilai_Investasi: roundMoney_(nilaiInvestasi) || 0,
    Nilai_Kekayaan: nilaiKekayaan,
    Pemasukan_Bulan_Ini: roundMoney_(incNow) || 0,
    Pengeluaran_Bulan_Ini: roundMoney_(expNow) || 0,
    Surplus_Bulan_Ini: surplusNow,
    Rasio_Tabungan_Pct: rasioNow || 0,
    Pemasukan_Bulan_Lalu: roundMoney_(incPrev) || 0,
    Pengeluaran_Bulan_Lalu: roundMoney_(expPrev) || 0,
    Rasio_Tabungan_Bulan_Lalu_Pct: rasioPrev || 0,
    Delta_Pengeluaran_Pct: expPrev > 0 ? round1_(((expNow - expPrev) / expPrev) * 100) : 0,
    Delta_Pemasukan_Pct: incPrev > 0 ? round1_(((incNow - incPrev) / incPrev) * 100) : 0,
    Delta_Rasio_Tabungan_Poin: round1_(rasioNow - rasioPrev),
    Total_Tagihan_CC_Pending: roundMoney_(ccPending) || 0,
    Total_Tagihan_Rutin_Pending: roundMoney_(rutinPending) || 0,
    Total_Tagihan_Pending: roundMoney_(ccPending + rutinPending) || 0,
    Jumlah_Transaksi_Bulan_Ini: txCountNow,
    Skor_Kesehatan: skor,
    Label_Status_Keuangan: label
  };
}

function enrichKategoriRekap_(kategoriRows, katMap) {
  return kategoriRows.map(function (row) {
    const meta = katMap[row.Kategori.toLowerCase()] || {};
    return {
      Kategori: row.Kategori,
      Nominal: Number(row.Nominal) || 0,
      Persen_Pct: Number(row.Persen_Pct) || 0,
      Warna_Hex: meta.Warna_Hex || '#64748B',
      Ikon_Huruf: meta.Ikon_Huruf || row.Kategori.charAt(0).toUpperCase()
    };
  });
}

function computeExpenseByCategory_(txBulanIni, katMap) {
  const agg = {};
  let totalExp = 0;
  txBulanIni.forEach(function (tx) {
    if (tx.Tipe !== 'Expense' || isExcludedFromCashflow_(tx)) return;
    agg[tx.Kategori] = (agg[tx.Kategori] || 0) + tx.Nominal;
    totalExp += tx.Nominal;
  });

  return Object.keys(agg).map(function (kat) {
    const val = roundMoney_(agg[kat]) || 0;
    const meta = katMap[kat.toLowerCase()] || {};
    return {
      Kategori: kat,
      Nominal: val,
      Persen_Pct: totalExp > 0 ? round1_((val / totalExp) * 100) : 0,
      Warna_Hex: meta.Warna_Hex || '#64748B',
      Ikon_Huruf: meta.Ikon_Huruf || kat.charAt(0).toUpperCase()
    };
  }).sort(function (a, b) { return b.Nominal - a.Nominal; });
}

function computeTren6Bulan_(allTx, bulanAktif) {
  const buckets = {};
  const list = [];
  for (let i = -5; i <= 0; i++) {
    const m = shiftMonth_(bulanAktif, i);
    const obj = { Bulan: m, Label: formatMonthLabel_(m), Pemasukan: 0, Pengeluaran: 0, Net: 0 };
    buckets[m] = obj;
    list.push(obj);
  }

  allTx.filter(isActive_).forEach(function (tx) {
    if (isExcludedFromCashflow_(tx)) return;
    const b = buckets[tx.Tanggal.slice(0, 7)];
    if (!b) return;
    if (tx.Tipe === 'Income') b.Pemasukan += tx.Nominal;
    if (tx.Tipe === 'Expense') b.Pengeluaran += tx.Nominal;
  });

  list.forEach(function (b) {
    b.Pemasukan = Number(roundMoney_(b.Pemasukan)) || 0;
    b.Pengeluaran = Number(roundMoney_(b.Pengeluaran)) || 0;
    b.Net = Number(roundMoney_(b.Pemasukan - b.Pengeluaran)) || 0;
  });
  return list;
}

function computeGoalAccumulated_(logs, idGoal) {
  let total = 0;
  logs.forEach(function (l) {
    if (l.Status !== 'ACTIVE' || l.ID_Goal !== idGoal) return;
    total += (l.Arah === 'ADD' ? l.Nominal : -l.Nominal);
  });
  return roundMoney_(total) || 0;
}

function computeHealthScore_(rasioPct) {
  if (rasioPct >= 30) return 100;
  if (rasioPct >= 20) return 80;
  if (rasioPct >= 10) return 60;
  if (rasioPct >= 0) return 40;
  return 20;
}

// =====================================================================
// UTILITY HELPERS
// =====================================================================

function getSpreadsheet_() {
  const ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (ssId && String(ssId).trim()) {
    return SpreadsheetApp.openById(String(ssId).trim());
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error('Spreadsheet tidak ditemukan. Pasang script di dalam Spreadsheet atau isi SPREADSHEET_ID di Script Properties.');
  return active;
}

function getSheet_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('Tab Spreadsheet "' + name + '" tidak ditemukan.');
  return sh;
}

function findFirstEmptyRowByColA_(sheet) {
  return findFirstEmptyRowsByColA_(sheet, 1);
}

function findFirstEmptyRowsByColA_(sheet, count) {
  const need = Math.max(1, count || 1);
  const lastRow = Math.max(sheet.getLastRow(), 2);
  const colAVals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  let run = 0;
  for (let i = 0; i < colAVals.length; i++) {
    if (String(colAVals[i][0] || '').trim() === '') {
      run++;
      if (run === need) return (i + 2) - need + 1;
    } else {
      run = 0;
    }
  }
  return (lastRow + 1) - run;
}

function writeTxRows_(sheet, startRow, rows) {
  const numRows = rows.length;
  sheet.getRange(startRow, 1, numRows, SHEETS.TX.inputCols).setValues(rows);
  sheet.getRange(startRow, 2, numRows, 1).setNumberFormat(DATE_FMT);
  sheet.getRange(startRow, 7, numRows, 1).setNumberFormat('#,##0');
  sheet.getRange(startRow, 12, numRows, 1).setNumberFormat(TS_SHEET_FMT);
}

function softDeleteTxRow_(sheet, rowNum, nowTs) {
  sheet.getRange(rowNum, 11, 1, 2).setValues([['DELETED', nowTs]]);
  sheet.getRange(rowNum, 12).setNumberFormat(TS_SHEET_FMT);
}

function findTxConflicts_(allTx, tanggalStr, tipe, kategori, idAkun, nominal, noRef, idBatch) {
  return allTx.filter(function (tx) {
    if (tx.Status !== 'ACTIVE') return false;
    if (idBatch && tx.ID_Batch === idBatch) return false;
    if (noRef && tx.No_Ref && tx.No_Ref.toLowerCase() === noRef.toLowerCase()) return true;
    return tx.Tanggal === tanggalStr &&
      tx.Tipe === tipe &&
      tx.Kategori.toLowerCase() === kategori.toLowerCase() &&
      tx.ID_Akun === idAkun &&
      roundMoney_(tx.Nominal) === roundMoney_(nominal);
  }).slice(0, 5).map(function (tx) {
    return {
      ID_Transaksi: tx.ID_Transaksi,
      Tanggal: tx.Tanggal,
      Tipe: tx.Tipe,
      Kategori: tx.Kategori,
      ID_Akun: tx.ID_Akun,
      Nominal: tx.Nominal,
      Catatan: tx.Catatan,
      No_Ref: tx.No_Ref
    };
  });
}

function isAuthorized_(providedToken) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  if (!expected || !String(expected).trim()) return false;
  return String(providedToken || '') === String(expected);
}

function batchCacheKey_(action, idBatch) {
  return 'LAUNA_B_' + action + '_' + idBatch;
}

function getBatchCache_(action, idBatch) {
  try {
    const raw = CacheService.getScriptCache().get(batchCacheKey_(action, idBatch));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function setBatchCache_(action, idBatch, dataObj) {
  try {
    const raw = JSON.stringify(dataObj);
    if (raw.length < 95000) {
      CacheService.getScriptCache().put(batchCacheKey_(action, idBatch), raw, BATCH_CACHE_TTL_SEC);
    }
  } catch (e) {
    // Abaikan jika ukuran payload melebihi batas CacheService
  }
}

function removeBatchCache_(action, idBatch) {
  if (!idBatch) return;
  try {
    CacheService.getScriptCache().remove(batchCacheKey_(action, idBatch));
  } catch (e) {
    // Abaikan jika CacheService gagal
  }
}

function jsonResponse_(status, message, data, code, conflicts) {
  const body = { status: status, message: message };
  if (status === 'ok') {
    body.data = (data !== undefined && data !== null) ? data : {};
  } else if (status === 'warning') {
    body.code = code || 'DUPLICATE_REF_OR_SIMILAR';
    body.conflicts = conflicts || [];
  } else {
    body.code = code || 'SERVER_ERROR';
  }
  return ContentService.createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

function handleException_(err) {
  const msg = (err && err.message) ? err.message : String(err);
  return jsonResponse_('error', msg, null, 'SERVER_ERROR');
}

function err_(code, message) {
  return { status: 'error', code: code, message: message };
}

function genId_(prefix) {
  const ts = Utilities.formatDate(new Date(), TZ, 'yyyyMMddHHmmss');
  const rnd = Utilities.getUuid().slice(0, 6).toUpperCase();
  return prefix + '-' + ts + '-' + rnd;
}

function todayStr_() {
  return Utilities.formatDate(new Date(), TZ, DATE_FMT);
}

function nowTimestamp_() {
  return Utilities.formatDate(new Date(), TZ, TS_FMT);
}

function toWitaDateObject_(dateStr) {
  return Utilities.parseDate(dateStr + ' 12:00:00', TZ, 'yyyy-MM-dd HH:mm:ss');
}

function formatDateCell_(val) {
  if (!val) return '';
  if (val instanceof Date) return Utilities.formatDate(val, TZ, DATE_FMT);
  const s = String(val).trim();
  return isValidDate_(s) ? s : s.slice(0, 10);
}

function formatTsCell_(val) {
  if (!val) return '';
  if (val instanceof Date) return Utilities.formatDate(val, TZ, TS_FMT);
  const s = String(val).trim();
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/);
  if (m) {
    return m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]) + ' ' + pad2_(m[4]) + ':' + pad2_(m[5]) + ':' + pad2_(m[6]);
  }
  return s;
}

function pad2_(n) {
  return String(n).length < 2 ? '0' + n : String(n);
}

function formatMonthLabel_(ym) {
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
  const parts = String(ym || '').split('-');
  if (parts.length !== 2) return String(ym || '');
  const idx = parseInt(parts[1], 10) - 1;
  return (names[idx] || parts[1]) + " '" + parts[0].slice(2);
}

function normalizeDateInput_(val) {
  if (!val) return '';
  if (val instanceof Date) return Utilities.formatDate(val, TZ, DATE_FMT);
  const s = String(val).trim();
  return isValidDate_(s) ? s : '';
}

function normalizeMonth_(val) {
  if (!val) return '';
  if (val instanceof Date) return Utilities.formatDate(val, TZ, 'yyyy-MM');
  const s = String(val).replace(/^'/, '').trim();
  if (isValidMonth_(s)) return s;
  const sub = s.slice(0, 7);
  return isValidMonth_(sub) ? sub : '';
}

function normalizeBillFreq_(val) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'monthly') return 'Monthly';
  if (s === 'weekly') return 'Weekly';
  if (s === 'yearly') return 'Yearly';
  if (s === 'one-time' || s === 'onetime') return 'One-time';
  return '';
}

function dayToWitaDateStr_(day, refYm) {
  const ym = isValidMonth_(refYm) ? refYm : todayStr_().slice(0, 7);
  const parts = ym.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const safeDay = Math.min(Math.max(1, day), maxDay);
  return parts[0] + '-' + pad2_(month) + '-' + pad2_(safeDay);
}

function parseDueDateInput_(val, refYm) {
  if (val === undefined || val === null || val === '') return null;
  if (val instanceof Date) {
    const dStr = Utilities.formatDate(val, TZ, DATE_FMT);
    return { isDate: true, dateStr: dStr, sheetValue: toWitaDateObject_(dStr) };
  }
  const s = String(val).trim();
  if (isValidDate_(s)) {
    return { isDate: true, dateStr: s, sheetValue: toWitaDateObject_(s) };
  }
  if (/^\d{1,2}$/.test(s)) {
    const day = parseInt(s, 10);
    if (day >= 1 && day <= 31) {
      const dateStr = dayToWitaDateStr_(day, refYm);
      return { isDate: true, dateStr: dateStr, sheetValue: toWitaDateObject_(dateStr) };
    }
  }
  return null;
}

function shiftMonth_(ym, deltaMonths) {
  const parts = ym.split('-');
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = new Date(Date.UTC(y, m + deltaMonths, 15));
  return Utilities.formatDate(d, 'UTC', 'yyyy-MM');
}

function stripTransferPrefix_(note) {
  const s = String(note || '').trim();
  const idx = s.indexOf(' - ');
  if (/^(To|From)\s+/i.test(s)) {
    return idx !== -1 ? s.slice(idx + 3).trim() : '';
  }
  return s;
}

function isFormulaError_(val) {
  const s = String(val === null || val === undefined ? '' : val).trim();
  return s.indexOf('#') === 0;
}

function isValidDate_(s) {
  const str = String(s || '');
  const m = str.match(/^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
  if (!m) return false;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  const maxD = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d <= maxD;
}

function isValidMonth_(s) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s || ''));
}

function normalizeTxTipe_(val) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'income') return 'Income';
  if (s === 'expense') return 'Expense';
  return '';
}

function isActive_(item) {
  return item && String(item.Status || '').trim().toUpperCase() === 'ACTIVE';
}

function isAssetActive_(item) {
  if (!item) return false;
  const s = String(item.Status || '').trim().toUpperCase();
  return s === 'ACTIVE' || s === 'AKTIF';
}

function isTransferTx_(tx) {
  return tx && (String(tx.Kategori || '').trim().toLowerCase() === KAT_TRANSFER.toLowerCase() || Boolean(tx.Transfer_Group_ID));
}

function isAdjustmentTx_(tx) {
  return tx && String(tx.Kategori || '').trim().toLowerCase() === KAT_ADJUSTMENT.toLowerCase();
}

function isExcludedFromCashflow_(tx) {
  return isTransferTx_(tx) || isAdjustmentTx_(tx);
}

function stripRow_(obj) {
  const copy = Object.assign({}, obj);
  delete copy._row;
  return copy;
}

function enrichTx_(tx, akunMap) {
  const copy = stripRow_(tx);
  copy.Nama_Akun = (akunMap[tx.ID_Akun] && akunMap[tx.ID_Akun].Nama_Akun) ? akunMap[tx.ID_Akun].Nama_Akun : tx.ID_Akun;
  return copy;
}

function sortTxDesc_(a, b) {
  if (a.Tanggal !== b.Tanggal) return a.Tanggal < b.Tanggal ? 1 : -1;
  if (a.Updated_At !== b.Updated_At) return a.Updated_At < b.Updated_At ? 1 : -1;
  return a.ID_Transaksi < b.ID_Transaksi ? 1 : -1;
}

function sortDateDesc_(a, b) {
  if (a.Tanggal !== b.Tanggal) return a.Tanggal < b.Tanggal ? 1 : -1;
  return (a.ID_Mutasi || '') < (b.ID_Mutasi || '') ? 1 : -1;
}

function buildMap_(arr, keyName) {
  const map = {};
  arr.forEach(function (item) { map[item[keyName]] = item; });
  return map;
}

function buildKatMap_(arr) {
  const map = {};
  arr.forEach(function (item) {
    if (isActive_(item)) map[item.Nama_Kategori.toLowerCase()] = item;
  });
  return map;
}

function buildSettingsMap_(arr) {
  const map = {};
  arr.forEach(function (item) { map[item.Key] = item.Value; });
  return map;
}

function toNumber_(val, fallback) {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (val === '' || val === null || val === undefined) return fallback;
  let cleaned = String(val).trim().replace(/[^0-9.,\-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === ',') return fallback;

  if (cleaned.indexOf('.') !== -1 && cleaned.indexOf(',') !== -1) {
    cleaned = cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(/,/g, '');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '');
  } else if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (cleaned.indexOf(',') !== -1) {
    cleaned = cleaned.replace(',', '.');
  }

  const n = Number(cleaned);
  return isNaN(n) ? fallback : n;
}

function toNullableNumber_(val) {
  if (val === '' || val === null || val === undefined) return null;
  const n = toNumber_(val, NaN);
  return isNaN(n) ? null : n;
}

function toPositiveNumber_(val) {
  const n = toNumber_(val, NaN);
  if (isNaN(n) || n <= 0) return 0;
  return roundMoney_(n);
}

function normalizePctByFormat_(val, fmt) {
  const n = toNumber_(val, 0);
  const cleanFmt = String(fmt || '').replace(/"[^"]*"/g, '').replace(/\\./g, '');
  if (cleanFmt.indexOf('%') !== -1) {
    return Number(round1_(n * 100)) || 0;
  }
  return Number(round1_(n)) || 0;
}

function roundMoney_(n) {
  return Math.round(n) || 0;
}

function round1_(n) {
  return Math.round(n * 10) / 10;
}
