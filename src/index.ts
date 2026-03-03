import { getWhatsAppClient } from "./whatsapp/client.js";
import { setupMessageListener } from "./whatsapp/listener.js";
import { ensureDatabase } from "./notion/database.js";
import { startScheduler } from "./scheduler/daily-reminder.js";

async function main() {
  console.log("🚀 Iniciando Asistente de Tareas WhatsApp → Notion\n");

  // 1. Asegurar que la base de datos de Notion existe
  await ensureDatabase();

  // 2. Inicializar WhatsApp
  const client = getWhatsAppClient();

  client.on("ready", () => {
    // 3. Configurar listener de mensajes
    setupMessageListener(client);

    // 4. Iniciar scheduler de recordatorios diarios
    startScheduler();

    console.log("\n🟢 Sistema activo. Presiona Ctrl+C para detener.\n");
  });

  // Iniciar conexión
  await client.initialize();

  // Graceful shutdown
  const shutdown = async () => {
    console.log("\n🛑 Cerrando...");
    try {
      await client.destroy();
    } catch {
      // Ignorar errores al cerrar
    }
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("❌ Error fatal:", err);
  process.exit(1);
});
