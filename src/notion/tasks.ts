import { notion } from "./client.js";
import { getDatabaseId } from "./database.js";
import type { Task, NotionTask } from "../types.js";

export async function createTask(task: Task): Promise<string> {
  const dbId = getDatabaseId();

  const properties: Record<string, any> = {
    Tarea: { title: [{ text: { content: task.description } }] },
    Estado: { select: { name: "Pendiente" } },
    Responsable: { rich_text: [{ text: { content: task.assignee } }] },
    Contacto: { rich_text: [{ text: { content: task.source } }] },
    Prioridad: { select: { name: task.priority } },
    "Mensaje original": {
      rich_text: [
        { text: { content: task.originalMessage.substring(0, 2000) } },
      ],
    },
    "Fecha detectada": { date: { start: new Date().toISOString() } },
  };

  if (task.deadline) {
    properties["Fecha límite"] = { date: { start: task.deadline } };
  }

  const response = await notion.pages.create({
    parent: { database_id: dbId },
    properties,
  });

  return response.id;
}

export async function getPendingTasks(): Promise<NotionTask[]> {
  const dbId = getDatabaseId();

  const response = await notion.databases.query({
    database_id: dbId,
    filter: {
      property: "Estado",
      select: { does_not_equal: "Completada" },
    },
    sorts: [
      { property: "Prioridad", direction: "ascending" },
      { property: "Fecha detectada", direction: "descending" },
    ],
  });

  return response.results.map((page: any) => {
    const props = page.properties;
    return {
      notionPageId: page.id,
      description: props.Tarea?.title?.[0]?.plain_text || "",
      status: props.Estado?.select?.name || "Pendiente",
      assignee: props.Responsable?.rich_text?.[0]?.plain_text || "",
      source: props.Contacto?.rich_text?.[0]?.plain_text || "",
      deadline: props["Fecha límite"]?.date?.start || null,
      priority: props.Prioridad?.select?.name || "Media",
      originalMessage:
        props["Mensaje original"]?.rich_text?.[0]?.plain_text || "",
      timestamp: new Date(props["Fecha detectada"]?.date?.start || Date.now()),
      detectedAt: new Date(
        props["Fecha detectada"]?.date?.start || Date.now()
      ),
      lastReminderAt: props["Último recordatorio"]?.date?.start
        ? new Date(props["Último recordatorio"].date.start)
        : null,
    };
  });
}

export async function updateTaskReminderDate(
  pageId: string
): Promise<void> {
  await notion.pages.update({
    page_id: pageId,
    properties: {
      "Último recordatorio": { date: { start: new Date().toISOString() } },
    },
  });
}
