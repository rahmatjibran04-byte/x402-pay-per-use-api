/**
 * Tes HTTP end-to-end (tanpa jaringan asli):
 * panggilan ke fasilitator x402 diganti dengan mock fetch, sehingga
 * alur 402 -> bayar -> verifikasi -> settlement -> ringkasan bisa
 * diuji sepenuhnya secara lokal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { createApp } from "../src/app";
import { ReceiptStore } from "../src/receipts";

const FACILITATOR_URL = "http://facilitator.test";
const PAYER = "0x1111111111111111111111111111111111111111";
const PAY_TO = "0x5Aa374851233e1E8B90AB5d7ea5fD56e0CBF63E9";
const TX_HASH =
  "0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd";

/** Header PAYMENT-SIGNATURE palsu (format x402 v2, skema exact, EVM). x402 v2 memakai header PAYMENT-SIGNATURE; X-PAYMENT hanya untuk v1. */
function fakePaymentHeader(accepted: unknown): string {
  const payload = {
    x402Version: 2,
    scheme: "exact",
    network: "eip155:84532",
    // Client x402 asli menyalin SATU entri `accepts` dari respons 402
    // ke field `accepted` ini. Tanpa field ini server menjawab
    // "No matching payment requirements".
    accepted,
    payload: {
      signature: "0x" + "11".repeat(65),
      authorization: {
        from: PAYER,
        to: PAY_TO,
        value: "10000",
        validAfter: "0",
        validBefore: "9999999999",
        nonce: "0x" + "22".repeat(32),
      },
    },
  };
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

/** Ambil entri `accepts[0]` dari respons 402, seperti client x402 asli. */
async function fetchAcceptedRequirements(
  app: Express,
): Promise<unknown> {
  const res = await request(app)
    .post("/summarize")
    .send({ text: SAMPLE_TEXT, sentences: 2 });
  expect(res.status).toBe(402);
  const header = res.headers["payment-required"] as string;
  const details = JSON.parse(
    Buffer.from(header, "base64").toString("utf8"),
  ) as { accepts: unknown[] };
  return details.accepts[0];
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Mock fetch untuk fasilitator:
 * - /supported: jenis pembayaran yang didukung
 * - /verify: "ok" = pembayaran valid, "invalid" = tidak valid
 * - /settle: settlement berhasil dengan hash transaksi palsu
 */
function mockFacilitator(mode: "ok" | "invalid" = "ok") {
  const fetchMock = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes("/verify")) {
      return mode === "ok"
        ? jsonResponse({ isValid: true, payer: PAYER })
        : jsonResponse({
            isValid: false,
            invalidReason: "invalid_signature",
          });
    }
    if (u.includes("/settle")) {
      return jsonResponse({
        success: true,
        transaction: TX_HASH,
        network: "eip155:84532",
      });
    }
    if (u.includes("/supported")) {
      return jsonResponse({
        kinds: [{ x402Version: 2, scheme: "exact", network: "eip155:84532" }],
        extensions: [],
        signers: {},
      });
    }
    throw new Error(`fetch tak terduga di tes: ${u}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const SAMPLE_TEXT =
  "Blockchain adalah teknologi buku besar terdistribusi. " +
  "Teknologi blockchain mencatat transaksi secara transparan. " +
  "Teknologi blockchain dipakai untuk pembayaran lintas negara. " +
  "Smart contract berjalan otomatis di blockchain.";

describe("endpoint gratis", () => {
  let app: Awaited<ReturnType<typeof createApp>>["app"];

  beforeEach(async () => {
    // Mock dipasang DULU: createApp() memanggil /supported saat init.
    mockFacilitator("ok");
    app = (
      await createApp({
        facilitatorUrl: FACILITATOR_URL,
        syncFacilitator: false,
      })
    ).app;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("GET / menjelaskan API, harga, dan jaringan", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.body.price).toBe("$0.01");
    expect(res.body.network).toBe("eip155:84532");
    expect(res.body.networkName).toBe("Base Sepolia");
    expect(res.body.payTo).toBe(PAY_TO);
  });

  it("GET /health menjawab ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("GET /price menampilkan harga dan alamat penerima", async () => {
    const res = await request(app).get("/price");
    expect(res.status).toBe(200);
    expect(res.body.price).toBe("$0.01");
    expect(res.body.asset).toBe("USDC");
    expect(res.body.payTo).toBe(PAY_TO);
  });

  it("GET /receipts awalnya kosong", async () => {
    const res = await request(app).get("/receipts");
    expect(res.status).toBe(200);
    expect(res.body.receipts).toEqual([]);
  });
});

describe("POST /summarize tanpa bayar", () => {
  let app: Awaited<ReturnType<typeof createApp>>["app"];

  beforeEach(async () => {
    // Mock dipasang DULU: createApp() memanggil /supported saat init.
    mockFacilitator("ok");
    app = (
      await createApp({
        facilitatorUrl: FACILITATOR_URL,
        syncFacilitator: false,
      })
    ).app;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("tanpa header bayar dibalas 402 dengan rincian pembayaran", async () => {
    const res = await request(app)
      .post("/summarize")
      .send({ text: SAMPLE_TEXT, sentences: 2 });
    expect(res.status).toBe(402);
    expect(res.body).toEqual({ error: "Payment required" });
    // x402 v2 menaruh rincian pembayaran di header PAYMENT-REQUIRED
    // (base64 JSON), bukan di body.
    const header = res.headers["payment-required"] as string;
    expect(header).toBeTruthy();
    const details = JSON.parse(
      Buffer.from(header, "base64").toString("utf8"),
    ) as {
      accepts: Array<{
        scheme: string;
        network: string;
        amount: string;
        asset: string;
        payTo: string;
      }>;
    };
    expect(Array.isArray(details.accepts)).toBe(true);
    expect(details.accepts.length).toBeGreaterThan(0);
    const accept = details.accepts[0];
    expect(accept.network).toBe("eip155:84532");
    expect(accept.scheme).toBe("exact");
    // Harga 0,01 USDC = 10000 satuan terkecil USDC.
    expect(accept.amount).toBe("10000");
    expect(accept.asset).toBe("0x036CbD53842c5426634e7929541eC2318f3dCF7e");
    expect(accept.payTo).toBe(PAY_TO);
  });

  it("teks kosong ditolak 400 SEBELUM diminta bayar", async () => {
    const res = await request(app).post("/summarize").send({ text: "   " });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/text/);
  });

  it("jumlah kalimat di luar 1-10 ditolak 400", async () => {
    const res = await request(app)
      .post("/summarize")
      .send({ text: SAMPLE_TEXT, sentences: 99 });
    expect(res.status).toBe(400);
  });

  it("body bukan JSON dibalas 400 JSON, bukan HTML", async () => {
    const res = await request(app)
      .post("/summarize")
      .set("Content-Type", "application/json")
      .send("{bukan json");
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });
});

describe("POST /summarize dengan bayar (fasilitator di-mock)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("pembayaran valid -> 200 dengan ringkasan + receipt tercatat", async () => {
    const store = new ReceiptStore();
    mockFacilitator("ok");
    const { app } = await createApp({
      facilitatorUrl: FACILITATOR_URL,
      syncFacilitator: false,
      receiptStore: store,
    });
    const accepted = await fetchAcceptedRequirements(app);

    const res = await request(app)
      .post("/summarize")
      .set("PAYMENT-SIGNATURE", fakePaymentHeader(accepted))
      .send({ text: SAMPLE_TEXT, sentences: 2 });

    expect(res.status).toBe(200);
    expect(res.body.sentenceCount).toBe(2);
    expect(res.body.summary).toContain("blockchain");
    expect(res.body.pricePaidUsdc).toBe("0.01");

    // Receipt tercatat setelah settlement berhasil.
    const receipts = await request(app).get("/receipts");
    expect(receipts.body.receipts).toHaveLength(1);
    expect(receipts.body.receipts[0]).toMatchObject({
      payer: PAYER,
      amountUsdc: "0.01",
      transactionHash: TX_HASH,
      network: "Base Sepolia",
      endpoint: "POST /summarize",
    });
    expect(store.list()).toHaveLength(1);
  });

  it("pembayaran tidak valid -> 402 dan receipt TIDAK tercatat", async () => {
    const store = new ReceiptStore();
    mockFacilitator("invalid");
    const { app } = await createApp({
      facilitatorUrl: FACILITATOR_URL,
      syncFacilitator: false,
      receiptStore: store,
    });
    const accepted = await fetchAcceptedRequirements(app);

    const res = await request(app)
      .post("/summarize")
      .set("PAYMENT-SIGNATURE", fakePaymentHeader(accepted))
      .send({ text: SAMPLE_TEXT, sentences: 2 });

    expect(res.status).toBe(402);
    expect(store.list()).toHaveLength(0);
  });

  it("request berbayar dengan body tidak valid -> 400, bukan 402", async () => {
    mockFacilitator("ok");
    const { app } = await createApp({
      facilitatorUrl: FACILITATOR_URL,
      syncFacilitator: false,
    });
    const accepted = await fetchAcceptedRequirements(app);

    const res = await request(app)
      .post("/summarize")
      .set("PAYMENT-SIGNATURE", fakePaymentHeader(accepted))
      .send({ text: "" });
    // Validasi jalan sebelum paywall, jadi tetap 400.
    expect(res.status).toBe(400);
  });
});
