/**
 * Server Express + x402 v2.
 *
 * Alur satu panggilan berbayar (POST /summarize):
 *   1. Validasi isi dulu (teks kosong / terlalu panjang / jumlah kalimat
 *      tidak valid) — supaya tidak ada yang membayar untuk request yang
 *      jelas-jelas tidak bisa diproses.
 *   2. Middleware x402: kalau request belum membawa bukti bayar, balas
 *      HTTP 402 dengan rincian pembayaran (harga, jaringan, alamat
 *      penerima). Client membayar USDC lewat wallet-nya sendiri, lalu
 *      mengulang request dengan header X-PAYMENT.
 *   3. Fasilitator publik (x402.org) memverifikasi tanda tangan dan
 *      mengeksekusi pembayaran on-chain. Server ini tidak pernah
 *      memegang private key.
 *   4. Setelah settlement berhasil, receipt dicatat (hook onAfterSettle),
 *      lalu handler membuat ringkasan.
 *
 * Endpoint gratis (tanpa bayar): GET /, GET /health, GET /price,
 * GET /receipts.
 */

import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";
import {
  DEFAULT_SENTENCES,
  FACILITATOR_URL,
  MAX_SENTENCES,
  MAX_TEXT_CHARS,
  NETWORK,
  NETWORK_NAME,
  PAY_TO,
  PRICE_USD,
  PRICE_USDC_ATOMIC,
  USDC_BASE_SEPOLIA,
} from "./config.js";
import { summarize } from "./summarize.js";
import { atomicToUsdc, ReceiptStore } from "./receipts.js";

export interface AppOptions {
  /** Alamat penerima pembayaran (default: wallet publik Jibran). */
  payTo?: string;
  /** URL fasilitator x402 (default: fasilitator publik Coinbase). */
  facilitatorUrl?: string;
  /**
   * Sinkronisasi ke fasilitator saat middleware dibuat. Matikan di tes
   * supaya tes tidak butuh jaringan (default: true).
   */
  syncFacilitator?: boolean;
  /** Store receipt (default: store baru yang kosong). */
  receiptStore?: ReceiptStore;
}

export interface CreatedApp {
  app: express.Express;
  receiptStore: ReceiptStore;
}

function errorJson(res: Response, status: number, message: string) {
  return res.status(status).json({ error: message });
}

/** Validasi body /summarize SEBELUM pembayaran diminta. */
function validateSummarizeBody(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const { text, sentences } = body;

  if (typeof text !== "string" || text.trim().length === 0) {
    return errorJson(
      res,
      400,
      "Field 'text' harus berupa teks yang tidak kosong.",
    );
  }
  if (text.length > MAX_TEXT_CHARS) {
    return errorJson(
      res,
      400,
      `Teks maksimal ${MAX_TEXT_CHARS.toLocaleString("id-ID")} karakter.`,
    );
  }
  if (
    sentences !== undefined &&
    (!Number.isInteger(sentences) ||
      (sentences as number) < 1 ||
      (sentences as number) > MAX_SENTENCES)
  ) {
    return errorJson(
      res,
      400,
      `Field 'sentences' harus angka bulat 1-${MAX_SENTENCES}.`,
    );
  }
  next();
}

export async function createApp(options: AppOptions = {}): Promise<CreatedApp> {
  const payTo = options.payTo ?? PAY_TO;
  const facilitatorUrl = options.facilitatorUrl ?? FACILITATOR_URL;
  const receiptStore = options.receiptStore ?? new ReceiptStore();

  // Fasilitator publik: memverifikasi + mengeksekusi pembayaran.
  const facilitatorClient = new HTTPFacilitatorClient({
    url: facilitatorUrl,
  });
  const resourceServer = new x402ResourceServer(facilitatorClient).register(
    NETWORK,
    new ExactEvmScheme(),
  );

  // WAJIB sebelum request pertama: ambil daftar pembayaran yang
  // didukung fasilitator (GET /supported). Tanpa ini, middleware
  // tidak bisa menyusun rincian 402 dan semua request berbayar 500.
  // Kalau fasilitator tidak bisa dihubungi, server gagal start dengan
  // error yang jelas — lebih baik daripada diam-diam rusak.
  await resourceServer.initialize();

  // Catat receipt HANYA setelah settlement benar-benar berhasil.
  // Hook ini tidak jalan kalau pembayaran gagal atau tidak valid.
  resourceServer.onAfterSettle(async ({ paymentPayload, result }) => {
    const authorization = (
      paymentPayload as unknown as {
        payload?: { authorization?: { from?: string; value?: string } };
      }
    ).payload?.authorization;
    const amountAtomic = result.amount ?? authorization?.value ?? PRICE_USDC_ATOMIC;
    receiptStore.add({
      payer: result.payer ?? authorization?.from ?? "unknown",
      amountAtomic,
      amountUsdc: atomicToUsdc(amountAtomic),
      transactionHash: result.transaction,
      network: NETWORK_NAME,
      endpoint: "POST /summarize",
      settledAt: new Date().toISOString(),
    });
  });

  const app = express();
  app.use(express.json({ limit: "100kb" }));

  // JSON yang rusak dibalas JSON juga (bukan halaman error HTML).
  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: Request,
      res: Response,
      next: NextFunction,
    ) => {
      if (err.type === "entity.parse.failed") {
        return errorJson(res, 400, "Body request bukan JSON yang valid.");
      }
      next(err);
    },
  );

  app.get("/", (_req, res) => {
    res.json({
      name: "x402 Pay-Per-Use API",
      description:
        "Ringkasan teks berbayar: 0,01 USDC per panggilan, dibayar lewat protokol x402 di Base Sepolia.",
      price: PRICE_USD,
      priceAtomicUsdc: PRICE_USDC_ATOMIC,
      asset: "USDC",
      assetAddress: USDC_BASE_SEPOLIA,
      network: NETWORK,
      networkName: NETWORK_NAME,
      payTo,
      endpoints: {
        free: ["GET /", "GET /health", "GET /price", "GET /receipts"],
        paid: ["POST /summarize — 0,01 USDC per panggilan"],
      },
      docs: "Lihat README.md untuk cara memakai API ini.",
    });
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/price", (_req, res) => {
    res.json({
      endpoint: "POST /summarize",
      price: PRICE_USD,
      priceAtomicUsdc: PRICE_USDC_ATOMIC,
      asset: "USDC",
      assetAddress: USDC_BASE_SEPOLIA,
      network: NETWORK,
      networkName: NETWORK_NAME,
      payTo,
      facilitator: facilitatorUrl,
    });
  });

  app.get("/receipts", (_req, res) => {
    res.json({ receipts: receiptStore.list() });
  });

  app.post(
    "/summarize",
    validateSummarizeBody,
    paymentMiddleware(
      {
        "POST /summarize": {
          accepts: [
            {
              scheme: "exact",
              price: PRICE_USD,
              network: NETWORK,
              payTo: payTo as `0x${string}`,
            },
          ],
          description:
            "Ringkasan teks (maks 3 kalimat default). Bayar 0,01 USDC sekali per panggilan.",
        },
      },
      resourceServer,
      undefined,
      undefined,
      options.syncFacilitator ?? true,
    ),
    (req: Request, res: Response) => {
      const body = req.body as { text: string; sentences?: number };
      const result = summarize(body.text, body.sentences ?? DEFAULT_SENTENCES);
      res.json({
        summary: result.summary,
        sentences: result.sentences,
        sentenceCount: result.sentenceCount,
        originalSentenceCount: result.originalSentenceCount,
        originalChars: result.originalChars,
        summaryChars: result.summaryChars,
        pricePaidUsdc: atomicToUsdc(PRICE_USDC_ATOMIC),
      });
    },
  );

  return { app, receiptStore };
}
