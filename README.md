# Launa Finance Pro V2.0

Aplikasi web manajemen keuangan pribadi berbasis **Google Sheets** + **Google Apps Script** (backend) + **HTML/CSS/JS statis** (GitHub Pages), dengan zona waktu utama `Asia/Makassar` (WITA / UTC+8) dan mata uang `IDR`.

## Pembaruan Utama V2.0
- **Rebrand Global**: Seluruh antarmuka diperbarui ke **Launa Finance Pro V2.0** (nama pendek: **Launa Finance Pro**, versi: **V2.0**), tanpa mengubah data `NAMA_SAPAAN` live (`Khoirul & Gina`).
- **Migrasi Penyimpanan Aman**: Prefix `localStorage` dimigrasikan dari `ffpro_*` ke `launa_ff_*` dengan fallback baca+salin otomatis agar kredensial, Web App URL, dan token yang sudah tersimpan tidak hilang.
- **Modul Portofolio, Neraca & Liabilitas V2.0**:
  - **4 Kartu KPI Neraca** (grid `2×2` di mobile): Total Aset (+Runway Dana Darurat), Total Liabilitas (+DSR), Net Worth (+Savings Rate), dan Debt-to-Asset Ratio (hijau `<30%`, kuning `30–50%`, merah `>50%`, `—` jika aset `0`).
  - **Tren Neraca** (Combo Stacked Bar + Line, palet CVD-safe + pola arsir diagonal `///` untuk CC/PayLater, toggle `6 Bln | 1 Thn | Semua`, mode tooltip-first di mobile, empty/1-month state bersih).
  - **Komposisi Aset vs Liabilitas** (Horizontal Stacked Bar + toggle `Saat Ini | vs Target` dengan target alokasi yang dapat diedit dan disimpan ke `Pengaturan_App`).
  - **Peta Alur Kas (Prinsip Kiyosaki)** (rekonsiliasi eksak `Income_Aktif + Income_Pasif === Expense_Total + Surplus`, node Surplus terpisah, feedback loop `Surplus ↺ Aset`, layout vertikal otomatis di mobile).
  - **Rasio Kebebasan Finansial** (jujur skala `0–100%` + zoom `0–10%` otomatis naik rentang, toggle `Bln Ini | Rata² 3 Bln`, asumsi yield bersih default `6%/thn` tersimpan di `Pengaturan_App`).
  - **Portofolio Aset Investasi** (dukungan `Tipe_Cashflow`: `Yield Tunai`, `Akumulasi NAB`, `Non-Yield`, inline quick-update harga, badge `Harga >30 hr`).
  - **Daftar Liabilitas** (baris otomatis read-only `Kartu Kredit` dari `Master_Akun`, progress bar `% lunas`, tombol `Bayar` pre-filled ke form transaksi, dan modal **Strategi Pelunasan Snowball vs Avalanche**).
- **Mode Privasi**: Tombol `Sembunyikan` menyamarkan seluruh nominal rupiah menjadi `Rp ••••••` termasuk tooltip grafik.
- **Skema Google Sheets & Backend (`backend/Code.gs`)**:
  - Perluasan `Portofolio_Investasi` (`L:Q`: `Kelas_Aset`, `Platform`, `Tipe_Cashflow`, `Est_Yield_Bln_Net`, `Likuiditas`, `Tgl_Update`).
  - Tab baru `Daftar_Liabilitas` dan `Snapshot_Neraca` (`Periode` unik, upsert).
  - Trigger otomatis `autoSnapshotPreviousMonth()` tanggal 1 dini hari WITA (merekam **bulan sebelumnya**).

## Panduan Deploy Google Apps Script (Backend V2.0)
1. Buka Google Sheets **Launa Finance Pro / FinanceFlow** → menu **Ekstensi → Apps Script**.
2. Backup kode lama, lalu salin isi file `backend/Code.gs` ke editor `Code.gs`.
3. Pastikan `API_TOKEN` sudah terisi di **Project Settings → Script Properties**.
4. Jalankan fungsi **`setupV2Sheets()`** sekali (idempoten & aman — tidak menghapus/menimpa data existing).
5. Jalankan fungsi **`installMonthlySnapshotTrigger()`** sekali untuk memasang trigger snapshot otomatis tanggal 1 jam 00:30 WITA tanpa duplikat.
6. Klik **Deploy → Manage deployments → Edit (ikon pensil) → Version: New version → Deploy**. (URL Web App tetap sama jika menggunakan *Manage deployments*).
7. Di aplikasi web, tekan **Refresh** atau **Simpan Snapshot** di halaman **Portofolio & Investasi**.

## Fitur Demo Mode
Dataset Demo V2.0 terekonsiliasi 100% (`selisih = 0`):
- Total Aset `Rp 50.000.000`, Total Liabilitas `Rp 10.000.000`, Net Worth `Rp 40.000.000`, DTA `20,0%`
- Income Aktif `Rp 17.965.500` + Pasif `Rp 175.000` = `Rp 18.140.500`
- Expense Rutin `Rp 16.351.961` + Cicilan Motor `Rp 1.000.000` = `Rp 17.351.961`
- Surplus `+Rp 788.539` (`Savings Rate 4,3%`), FF Ratio `1,01%`
