import { describe, expect, it } from "vitest";
import { splitSentences, summarize } from "../src/summarize";

const LONG_ID = [
  "Blockchain adalah teknologi buku besar terdistribusi yang mencatat transaksi secara transparan.",
  "Teknologi blockchain dipakai untuk pembayaran lintas negara tanpa bank perantara.",
  "Smart contract adalah program yang berjalan otomatis di blockchain ketika syarat terpenuhi.",
  "Teknologi blockchain juga dipakai untuk identitas digital dan rantai pasok.",
  "Banyak perusahaan besar kini menguji teknologi blockchain untuk efisiensi.",
  "Harga aset kripto sering naik turun mengikuti sentimen pasar.",
].join(" ");

describe("splitSentences", () => {
  it("memecah teks menjadi kalimat dan menjaga tanda baca", () => {
    expect(splitSentences("Halo dunia. Apa kabar? Baik!")).toEqual([
      "Halo dunia.",
      "Apa kabar?",
      "Baik!",
    ]);
  });

  it("teks kosong menghasilkan array kosong", () => {
    expect(splitSentences("")).toEqual([]);
    expect(splitSentences("   ")).toEqual([]);
  });

  it("teks tanpa tanda baca akhir dianggap satu kalimat", () => {
    expect(splitSentences("satu kalimat tanpa titik")).toEqual([
      "satu kalimat tanpa titik",
    ]);
  });
});

describe("summarize", () => {
  it("satu kalimat dikembalikan apa adanya", () => {
    const r = summarize("Hanya satu kalimat saja.", 3);
    expect(r.summary).toBe("Hanya satu kalimat saja.");
    expect(r.sentenceCount).toBe(1);
    expect(r.originalSentenceCount).toBe(1);
  });

  it("teks kosong menghasilkan ringkasan kosong", () => {
    const r = summarize("", 3);
    expect(r.summary).toBe("");
    expect(r.sentenceCount).toBe(0);
    expect(r.originalSentenceCount).toBe(0);
  });

  it("memilih kalimat yang paling mewakili isi (kata yang sering muncul)", () => {
    const r = summarize(LONG_ID, 3);
    expect(r.sentenceCount).toBe(3);
    // "blockchain" muncul di 5 dari 6 kalimat — kalimat tentang
    // teknologi blockchain harus menang atas kalimat harga kripto.
    expect(r.summary).toContain("blockchain");
    expect(r.summary).not.toContain("Harga aset kripto");
  });

  it("hasil ringkasan tetap dalam urutan asli teks", () => {
    const r = summarize(LONG_ID, 3);
    const positions = r.sentences.map((s) => LONG_ID.indexOf(s));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("jumlah kalimat mengikuti permintaan dan tidak melebihi isi", () => {
    expect(summarize(LONG_ID, 2).sentenceCount).toBe(2);
    expect(summarize(LONG_ID, 10).sentenceCount).toBe(6);
  });

  it("deterministik: teks yang sama selalu menghasilkan ringkasan yang sama", () => {
    expect(summarize(LONG_ID, 3)).toEqual(summarize(LONG_ID, 3));
  });

  it("bekerja untuk teks Inggris juga", () => {
    const text =
      "The vault accepts deposits in USDC. " +
      "Depositors receive shares in return. " +
      "The vault earns yield from its strategy. " +
      "Shares can be redeemed for USDC at any time. " +
      "The vault is paused only by its guardian.";
    const r = summarize(text, 2);
    expect(r.sentenceCount).toBe(2);
    expect(r.summary.length).toBeLessThan(text.length);
  });

  it("melaporkan jumlah karakter asli dan ringkasan", () => {
    const r = summarize(LONG_ID, 2);
    expect(r.originalChars).toBe(LONG_ID.length);
    expect(r.summaryChars).toBe(r.summary.length);
    expect(r.summaryChars).toBeLessThan(r.originalChars);
  });
});
