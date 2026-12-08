/**
 * Catatan pembayaran (receipt log) di memori.
 *
 * Setiap kali fasilitator berhasil menyelesaikan satu pembayaran,
 * satu receipt dicatat di sini. Data ini HANYA berisi info publik
 * dari transaksi on-chain (pembayar, jumlah, hash transaksi) — tidak
 * ada private key atau data pribadi. Isinya hilang kalau server
 * di-restart; ini sengaja, karena ini API contoh/portofolio, bukan
 * sistem akuntansi. Untuk produksi, simpan receipt ke database.
 */

export interface Receipt {
  /** Alamat wallet pembayar (publik). */
  payer: string;
  /** Jumlah yang dibayar, dalam satuan terkecil USDC (6 desimal). */
  amountAtomic: string;
  /** Jumlah yang dibayar, dalam USDC (mis. "0.01"). */
  amountUsdc: string;
  /** Hash transaksi settlement di Base Sepolia. */
  transactionHash: string;
  /** Jaringan tempat pembayaran terjadi. */
  network: string;
  /** Endpoint yang dibayar. */
  endpoint: string;
  /** Waktu settlement (ISO 8601). */
  settledAt: string;
}

const MAX_RECEIPTS = 100;

export class ReceiptStore {
  private items: Receipt[] = [];

  add(receipt: Receipt): void {
    this.items.unshift(receipt);
    if (this.items.length > MAX_RECEIPTS) {
      this.items.length = MAX_RECEIPTS;
    }
  }

  list(): Receipt[] {
    return [...this.items];
  }

  clear(): void {
    this.items = [];
  }
}

/** Ubah jumlah atomic USDC (6 desimal) menjadi tulisan USDC biasa. */
export function atomicToUsdc(amountAtomic: string): string {
  const value = BigInt(amountAtomic || "0");
  const whole = value / 1_000_000n;
  const frac = (value % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}
