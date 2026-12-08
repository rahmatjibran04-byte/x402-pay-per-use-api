/**
 * Peringkas teks ekstraktif — murni algoritma lokal, tanpa API key,
 * tanpa model AI, tanpa panggilan jaringan.
 *
 * Cara kerja: pecah teks jadi kalimat, hitung seberapa sering tiap kata
 * muncul (kata penghubung diabaikan), beri skor tiap kalimat dari jumlah
 * kata pentingnya, lalu ambil N kalimat dengan skor tertinggi dan
 * kembalikan dalam urutan aslinya supaya ringkasan tetap enak dibaca.
 */

export interface SummaryResult {
  /** Ringkasan: kalimat terpilih digabung kembali. */
  summary: string;
  /** Kalimat terpilih, dalam urutan aslinya. */
  sentences: string[];
  /** Jumlah kalimat dalam ringkasan. */
  sentenceCount: number;
  /** Jumlah kalimat dalam teks asli. */
  originalSentenceCount: number;
  /** Panjang teks asli (karakter). */
  originalChars: number;
  /** Panjang ringkasan (karakter). */
  summaryChars: number;
}

// Kata penghubung yang tidak membawa arti (Indonesia + Inggris).
// Kata-kata ini diabaikan saat menghitung skor kalimat.
const STOPWORDS = new Set([
  // Indonesia
  "yang", "dan", "di", "ke", "dari", "untuk", "dengan", "pada", "adalah",
  "ini", "itu", "saya", "kamu", "dia", "mereka", "kita", "kami", "anda",
  "juga", "tidak", "bukan", "sudah", "belum", "akan", "bisa", "dapat",
  "harus", "agar", "supaya", "karena", "tetapi", "namun", "atau", "jika",
  "kalau", "ketika", "saat", "seperti", "sebagai", "dalam", "antara",
  "oleh", "kepada", "tentang", "setelah", "sebelum", "sambil", "lebih",
  "paling", "sangat", "hanya", "saja", "pun", "lah", "nya", "apa",
  "siapa", "kapan", "dimana", "bagaimana", "mengapa", "berapa", "ada",
  "tiap", "setiap", "semua", "beberapa", "para", "satu", "dua", "tiga",
  // Inggris
  "the", "a", "an", "and", "or", "but", "of", "to", "in", "on", "for",
  "with", "at", "by", "from", "as", "is", "are", "was", "were", "be",
  "been", "it", "its", "this", "that", "these", "those", "he", "she",
  "they", "we", "you", "i", "his", "her", "their", "our", "your",
  "not", "no", "yes", "can", "could", "will", "would", "should",
  "have", "has", "had", "do", "does", "did", "so", "if", "when",
  "then", "than", "too", "very", "just", "about", "into", "over",
  "after", "before", "between", "through", "during", "each", "all",
  "some", "any", "more", "most", "other", "such", "only", "own",
  "same", "also", "how", "what", "who", "which", "where", "why",
]);

/** Pecah teks menjadi kalimat, tanda baca akhir kalimat tetap menempel. */
export function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?]+[.!?]+["')\]]*\s*/g);
  if (!matches) {
    const trimmed = text.trim();
    return trimmed ? [trimmed] : [];
  }
  const sentences = matches.map((s) => s.trim()).filter(Boolean);
  // Sisa teks tanpa tanda baca akhir (mis. kalimat terakhir tanpa titik).
  const consumed = matches.join("").length;
  const rest = text.slice(consumed).trim();
  if (rest) sentences.push(rest);
  return sentences;
}

/** Ambil kata-kata penting dari sebuah kalimat (huruf kecil, tanpa stopword). */
function keywords(sentence: string): string[] {
  return sentence
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

/**
 * Ringkas `text` menjadi paling banyak `maxSentences` kalimat.
 * Deterministik: teks yang sama selalu menghasilkan ringkasan yang sama.
 */
export function summarize(text: string, maxSentences = 3): SummaryResult {
  const originalChars = text.length;
  const all = splitSentences(text);
  const n = Math.max(1, Math.min(Math.floor(maxSentences) || 3, all.length));

  if (all.length === 0) {
    return {
      summary: "",
      sentences: [],
      sentenceCount: 0,
      originalSentenceCount: 0,
      originalChars,
      summaryChars: 0,
    };
  }

  // 1. Hitung frekuensi tiap kata penting di seluruh teks.
  const freq = new Map<string, number>();
  const perSentence = all.map((s) => {
    const words = keywords(s);
    for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);
    return words;
  });

  // 2. Skor kalimat = jumlah frekuensi kata-katanya.
  //    Kalimat yang memakai kata yang sering muncul dianggap paling mewakili isi.
  const scored = all.map((sentence, i) => ({
    sentence,
    index: i,
    score: perSentence[i].reduce((sum, w) => sum + (freq.get(w) ?? 0), 0),
  }));

  // 3. Ambil N skor tertinggi (kalimat awal menang kalau skor sama),
  //    lalu kembalikan ke urutan asli supaya enak dibaca.
  const picked = [...scored]
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, n)
    .sort((a, b) => a.index - b.index)
    .map((s) => s.sentence);

  const summary = picked.join(" ");
  return {
    summary,
    sentences: picked,
    sentenceCount: picked.length,
    originalSentenceCount: all.length,
    originalChars,
    summaryChars: summary.length,
  };
}
