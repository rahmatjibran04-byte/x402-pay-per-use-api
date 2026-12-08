# x402 Pay-Per-Use API — Ringkas Teks, Bayar 0,01 USDC

API kecil yang menagih **0,01 USDC per panggilan** lewat protokol
[x402](https://x402.org) (Coinbase) di jaringan **Base Sepolia**.
Satu endpoint berbayar: kirim teks, terima ringkasannya. Tanpa login,
tanpa API key, tanpa langganan — bayar per pakai, langsung dari wallet.

Dibuat sebagai proyek portofolio kedua setelah
[ERC-4626 USDC Vault](https://github.com/rahmatjibran04-byte/erc4626-usdc-vault):
proyek pertama membuktikan bisa menulis dan men-deploy smart contract,
proyek ini membuktikan bisa membangun rel pembayaran stablecoin untuk
layanan AI — dua hal yang dicari pasar blockchain tahun 2026.

## Cara kerja (singkat)

1. Kamu kirim teks ke `POST /summarize`.
2. Server menjawab **HTTP 402** berisi rincian pembayaran: 0,01 USDC,
   jaringan Base Sepolia, alamat penerima.
3. Wallet kamu membayar USDC dan mengulang request dengan bukti bayar
   (header `X-PAYMENT`).
4. Fasilitator publik x402 memverifikasi tanda tangan dan mengeksekusi
   pembayaran on-chain. **Server ini tidak pernah memegang private key
   siapa pun.**
5. Setelah pembayaran berhasil, server mengembalikan ringkasan dan
   mencatat receipt-nya (lihat `GET /receipts`).

## Endpoint

| Endpoint | Bayar? | Keterangan |
|---|---|---|
| `GET /` | Gratis | Info API, harga, jaringan, alamat penerima |
| `GET /health` | Gratis | Cek server hidup (`{"status":"ok"}`) |
| `GET /price` | Gratis | Harga dan detail pembayaran |
| `GET /receipts` | Gratis | Daftar pembayaran yang berhasil (di memori) |
| `POST /summarize` | 0,01 USDC | Ringkas teks |

### POST /summarize

Request (JSON):

```json
{
  "text": "Teks panjang yang mau diringkas...",
  "sentences": 3
}
```

- `text` (wajib): teks yang diringkas, maksimal 50.000 karakter.
- `sentences` (opsional): jumlah kalimat ringkasan, 1–10, default 3.

Respons sukses (setelah bayar):

```json
{
  "summary": "Kalimat satu. Kalimat dua.",
  "sentences": ["Kalimat satu.", "Kalimat dua."],
  "sentenceCount": 2,
  "originalSentenceCount": 12,
  "originalChars": 1800,
  "summaryChars": 120,
  "pricePaidUsdc": "0.01"
}
```

Respons tanpa bayar (HTTP 402) — bodynya cuma ini:

```json
{ "error": "Payment required" }
```

Rincian pembayaran ada di header **`PAYMENT-REQUIRED`** (JSON yang
di-base64), isinya antara lain:

```json
{
  "x402Version": 2,
  "error": "Payment required",
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:84532",
      "amount": "10000",
      "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      "payTo": "0x5Aa3...F63E9"
    }
  ]
}
```

## Cara jalanin lokal

Butuh Node.js 20+ (tes memakai Node 24).

```bash
npm install
npm run dev      # jalan di http://localhost:3000
```

Untuk build produksi:

```bash
npm run build
npm start
```

Pengaturan lewat environment (semua opsional):

```bash
PAY_TO=0x...            # alamat penerima (default: wallet Jibran)
FACILITATOR_URL=https://x402.org/facilitator
PORT=3000
```

## Cara tes

```bash
npm test
```

Tes memakai [Vitest](https://vitest.dev) + Supertest. Panggilan ke
fasilitator x402 diganti mock, jadi **tes jalan sepenuhnya offline**
dan tidak butuh wallet, ETH, atau USDC asli.

Yang dites:

- **Perangkas teks** (`test/summarize.test.ts`): kalimat terpilih,
  urutan asli, batas jumlah, teks kosong, deterministik.
- **API** (`test/app.test.ts`): endpoint gratis, 402 tanpa bayar,
  validasi 400 sebelum bayar, alur bayar lengkap sampai receipt
  tercatat, pembayaran tidak valid ditolak 402 tanpa receipt.

## Cara coba bayar beneran (testnet)

1. Jalankan server (`npm run dev`).
2. Pastikan wallet kamu (mis. MetaMask) ada di jaringan **Base Sepolia**
   dan punya sedikit USDC testnet + ETH testnet untuk gas.
3. Pakai client x402, mis. `wrapFetchWithPayment` dari paket
   `@x402/fetch`, atau `curl` dua langkah: panggil dulu tanpa bayar
   untuk melihat rincian di header `PAYMENT-REQUIRED`, bayar lewat
   wallet, lalu ulang dengan header `PAYMENT-SIGNATURE` (x402 v2;
   `X-PAYMENT` hanya untuk v1).

USDC di Base Sepolia: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`.

## Cara kerja ringkasan

Peringkasnya ekstraktif dan deterministik (file `src/summarize.ts`):
pecah teks jadi kalimat, hitung kata yang sering muncul, beri skor
tiap kalimat, ambil kalimat dengan skor tertinggi, kembalikan dalam
urutan asli. Tidak ada model AI dan tidak ada panggilan ke layanan
luar — sengaja, supaya endpoint ini gratis dioperasikan dan mudah
dites. Kelemahannya jujur: ringkasan hanya memilih kalimat yang sudah
ada, bukan menulis kalimat baru.

## Tradeoff desain (jujur)

1. **Peringkas ekstraktif, bukan AI generatif.** Murah, cepat, dan
   deterministik — tapi kualitas ringkasannya kalah dari model bahasa.
   Kalau nanti disambung ke LLM, yang berubah hanya isi fungsi
   `summarize()`, bukan rel pembayarannya.
2. **Harga tetap 0,01 USDC.** Sederhana dan mudah dipahami, tapi tidak
   membedakan teks pendek dan teks 50.000 karakter. Harga dinamis
   (mis. per 1.000 karakter) bisa ditambah nanti.
3. **Receipt hanya di memori.** Hilang kalau server restart. Untuk
   produksi, simpan ke database dan baca ulang dari event on-chain.
4. **Satu aset, satu jaringan.** Hanya USDC di Base Sepolia. x402
   mendukung banyak aset/jaringan; menambahnya tinggal menambah entri
   di `accepts`.
5. **Fasilitator publik.** Gratis dan tanpa API key, tapi server
   bergantung pada `x402.org`. Untuk produksi serius, jalankan
   fasilitator sendiri atau pakai fasilitator berbayar dengan SLA.
6. **Tidak ada batas pemakaian per pembayar (rate limit).** Satu wallet
   bisa memanggil berkali-kali selama membayar. Tambahkan rate limit
   sebelum dipakai ramai-ramai.

## Batasan

- Testnet saja. Jangan pakai untuk uang asli sebelum audit dan
  sebelum ganti jaringan ke mainnet dengan sengaja.
- **Tidak diaudit. Jangan pakai dengan dana asli.**

## Struktur file

```
src/
  config.ts      # harga, jaringan, alamat penerima, fasilitator
  summarize.ts   # peringkas teks (algoritma lokal)
  receipts.ts    # catatan pembayaran di memori
  app.ts         # server Express + middleware x402
  server.ts      # jalanin server
test/
  summarize.test.ts
  app.test.ts    # alur 402 -> bayar -> ringkasan (fasilitator di-mock)
```

## Lisensi

MIT.
