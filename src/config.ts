/**
 * Konfigurasi API. Semua nilai ini publik dan aman dibagikan:
 * tidak ada private key, seed, atau kredensial di file ini.
 */

// Alamat wallet publik penerima pembayaran (Jibran Rahmat Madani).
// Ini alamat publik — sama seperti nomor rekening yang boleh disebar.
export const PAY_TO =
  process.env.PAY_TO ?? "0x5Aa374851233e1E8B90AB5d7ea5fD56e0CBF63E9";

// Base Sepolia dalam format CAIP-2 yang dipakai x402 v2.
export const NETWORK = "eip155:84532";
export const NETWORK_NAME = "Base Sepolia";

// Harga per panggilan /summarize: 0,01 USDC.
export const PRICE_USD = "$0.01";
// 0,01 USDC dalam satuan terkecil USDC (6 desimal): 0,01 * 10^6.
export const PRICE_USDC_ATOMIC = "10000";
// Alamat resmi USDC di Base Sepolia (Circle).
export const USDC_BASE_SEPOLIA =
  "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

// Fasilitator x402 publik dari Coinbase — gratis, tanpa API key.
// Server ini tidak pernah memegang private key siapa pun: fasilitator
// hanya memverifikasi dan mengeksekusi pembayaran yang sudah
// ditandatangani oleh wallet si pembayar sendiri.
export const FACILITATOR_URL =
  process.env.FACILITATOR_URL ?? "https://x402.org/facilitator";

export const PORT = Number(process.env.PORT ?? 3000);

// Batas input supaya satu panggilan tidak bisa membebani server.
export const MAX_TEXT_CHARS = 50_000;
export const MAX_SENTENCES = 10;
export const DEFAULT_SENTENCES = 3;
