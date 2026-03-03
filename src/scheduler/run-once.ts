import { ensureDatabase } from "../notion/database.js";
import { sendDailyReminder } from "./daily-reminder.js";
import { getWhatsAppClient } from "../whatsapp/client.js";

// Script para ejecutar el recordatorio manualmente: npm run reminder
async function main() {
  console.log("🚀 Ejecutando recordatorio manual...\n");

  await ensureDatabase();

  const client = getWhatsAppClient();

  client.on("ready", async () => {
    await sendDailyReminder();
    console.log("\n✅ Listo. Cerrando...");
    process.exit(0);
  });

  await client.initialize();
}

main().catch((err) => {
  console.error("❌ Error:", err);
  process.exit(1);
});
