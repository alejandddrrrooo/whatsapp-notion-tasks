import { getWhatsAppClient } from "./whatsapp/client.js";
import { ensureDatabase } from "./notion/database.js";
import { matchesKeywords } from "./detector/keywords.js";
import { analyzeWithAI } from "./detector/ai-analyzer.js";
import { createTask } from "./notion/tasks.js";
import { config } from "./config.js";

const BATCH_SIZE = 100;
const DELAY_BETWEEN_AI_CALLS_MS = 500; // Evitar rate limiting

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function scanHistory() {
  console.log("🔍 Iniciando escaneo del historial...\n");

  await ensureDatabase();

  const client = getWhatsAppClient();

  client.on("ready", async () => {
    try {
      for (const contact of config.contacts.contacts) {
        console.log(`\n📱 Escaneando chat de: ${contact.name} (${contact.id})`);

        const chat = await client.getChatById(contact.id);

        // Cargar todos los mensajes disponibles
        console.log("   Cargando mensajes...");
        let allMessages: any[] = [];
        let previousCount = -1;

        // Fetch en lotes hasta que no haya más
        while (allMessages.length !== previousCount) {
          previousCount = allMessages.length;
          allMessages = await chat.fetchMessages({
            limit: allMessages.length + BATCH_SIZE,
          });
          console.log(`   ${allMessages.length} mensajes cargados...`);
        }

        console.log(
          `   Total: ${allMessages.length} mensajes en el historial\n`
        );

        // Filtrar mensajes de texto (no míos, no vacíos, con largo mínimo)
        const candidates = allMessages.filter(
          (m: any) => !m.fromMe && m.body && m.body.trim().length > 10
        );

        console.log(
          `   ${candidates.length} mensajes de texto del contacto para analizar\n`
        );

        if (candidates.length === 0) {
          console.log("   No se encontraron mensajes.");
          continue;
        }

        // Analizar cada candidato con IA
        let tasksFound = 0;
        for (let i = 0; i < candidates.length; i++) {
          const msg = candidates[i];
          const progress = `[${i + 1}/${candidates.length}]`;

          // Obtener contexto (mensajes cercanos)
          const msgIndex = allMessages.indexOf(msg);
          const contextStart = Math.max(0, msgIndex - 3);
          const contextEnd = Math.min(allMessages.length, msgIndex + 2);
          const contextMsgs = allMessages.slice(contextStart, contextEnd);
          const context = contextMsgs
            .map(
              (m: any) => `${m.fromMe ? "Yo" : contact.name}: ${m.body || ""}`
            )
            .join("\n");

          console.log(
            `   ${progress} Analizando: "${msg.body.substring(0, 60)}..."`
          );

          const result = await analyzeWithAI(
            msg.body,
            context,
            contact.name
          );

          if (result.isTask && result.task) {
            // Usar la fecha del mensaje original
            result.task.timestamp = new Date(msg.timestamp * 1000);
            await createTask(result.task);
            tasksFound++;
            console.log(`   ✅ TAREA: ${result.task.description}`);
          }

          // Esperar entre llamadas a la API
          await sleep(DELAY_BETWEEN_AI_CALLS_MS);
        }

        console.log(
          `\n   📊 Resumen para ${contact.name}: ${tasksFound} tareas encontradas de ${candidates.length} candidatos`
        );
      }

      console.log("\n\n🎉 Escaneo completo. Revisa tu base de datos en Notion.");
      process.exit(0);
    } catch (error) {
      console.error("❌ Error durante el escaneo:", error);
      process.exit(1);
    }
  });

  await client.initialize();
}

scanHistory().catch((err) => {
  console.error("❌ Error fatal:", err);
  process.exit(1);
});
