import { createApp } from "./app.js";
import { PORT } from "./config.js";

// createApp() menunggu fasilitator menjawab /supported dulu,
// jadi kalau x402.org tidak bisa dihubungi, errornya langsung
// kelihatan di sini, bukan sebagai 500 misterius di request pertama.
const { app } = await createApp();

app.listen(PORT, () => {
  console.log(`x402 Pay-Per-Use API jalan di http://localhost:${PORT}`);
  console.log(`POST /summarize — 0,01 USDC per panggilan (Base Sepolia)`);
  console.log(`GET  /price — lihat harga dan alamat penerima`);
});
