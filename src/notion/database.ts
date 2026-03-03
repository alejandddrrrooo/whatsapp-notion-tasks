import { notion } from "./client.js";
import { config } from "../config.js";

let databaseId = config.notionDatabaseId;

export async function ensureDatabase(): Promise<string> {
  if (databaseId) {
    console.log(`📋 Usando base de datos de Notion: ${databaseId}`);
    return databaseId;
  }

  if (!config.notionParentPageId) {
    console.error(
      "❌ Necesitas configurar NOTION_DATABASE_ID o NOTION_PARENT_PAGE_ID en .env"
    );
    process.exit(1);
  }

  console.log("📋 Creando base de datos 'Tareas WhatsApp' en Notion...");

  const response = await notion.databases.create({
    parent: { page_id: config.notionParentPageId },
    title: [{ type: "text", text: { content: "Tareas WhatsApp" } }],
    properties: {
      Tarea: { title: {} },
      Estado: {
        select: {
          options: [
            { name: "Pendiente", color: "red" },
            { name: "En progreso", color: "yellow" },
            { name: "Completada", color: "green" },
          ],
        },
      },
      Responsable: { rich_text: {} },
      Contacto: { rich_text: {} },
      "Fecha límite": { date: {} },
      Prioridad: {
        select: {
          options: [
            { name: "Alta", color: "red" },
            { name: "Media", color: "orange" },
            { name: "Baja", color: "blue" },
          ],
        },
      },
      "Mensaje original": { rich_text: {} },
      "Fecha detectada": { date: {} },
      "Último recordatorio": { date: {} },
    },
  });

  databaseId = response.id;
  console.log(`✅ Base de datos creada: ${databaseId}`);
  console.log(
    `   Agrega este ID a tu .env como NOTION_DATABASE_ID para no recrearla`
  );

  return databaseId;
}

export function getDatabaseId(): string {
  return databaseId;
}
