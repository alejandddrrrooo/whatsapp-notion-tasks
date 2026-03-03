import { config } from "../config.js";
import { matchesKeywords } from "../detector/keywords.js";
import { analyzeWithAI } from "../detector/ai-analyzer.js";
import { createTask } from "../notion/tasks.js";

function isMonitoredContact(contactId: string): boolean {
  return config.contacts.contacts.some((c) => c.id === contactId);
}

async function isMonitoredGroup(message: any): Promise<boolean> {
  const chat = await message.getChat();
  if (!chat.isGroup) return false;
  return config.contacts.groups.some((g) => g.name === chat.name);
}

export function setupMessageListener(client: any): void {
  client.on("message", async (message: any) => {
    try {
      if (message.fromMe) return;
      if (!message.body || message.body.trim().length === 0) return;

      const contactId = message.from;
      const isContact = isMonitoredContact(contactId);
      const isGroup = await isMonitoredGroup(message);

      if (!isContact && !isGroup) return;

      if (!matchesKeywords(message.body)) return;

      console.log(`🔍 Posible tarea detectada en chat: ${contactId}`);

      // Obtener contexto (últimos mensajes del chat)
      const chat = await message.getChat();
      const recentMessages = await chat.fetchMessages({ limit: 6 });
      const context = recentMessages
        .map((m: any) => `${m.fromMe ? "Yo" : "Contacto"}: ${m.body}`)
        .join("\n");

      const contactName =
        config.contacts.contacts.find((c) => c.id === contactId)?.name ||
        chat.name ||
        contactId;

      const result = await analyzeWithAI(message.body, context, contactName);

      if (result.isTask && result.task) {
        console.log(`✅ Tarea confirmada: ${result.task.description}`);
        await createTask(result.task);
        console.log(`📝 Tarea guardada en Notion`);
      } else {
        console.log(`ℹ️  No es una tarea, descartado`);
      }
    } catch (error) {
      console.error("❌ Error procesando mensaje:", error);
    }
  });

  console.log("👂 Escuchando mensajes de WhatsApp...");
}
