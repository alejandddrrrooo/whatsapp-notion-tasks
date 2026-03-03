import cron from "node-cron";
import { config } from "../config.js";
import { getPendingTasks, updateTaskReminderDate } from "../notion/tasks.js";
import { sendWhatsAppMessage } from "../whatsapp/client.js";

function formatTaskList(
  tasks: Awaited<ReturnType<typeof getPendingTasks>>
): string {
  if (tasks.length === 0) {
    return "🎉 ¡No tienes tareas pendientes! Todo al día.";
  }

  const priorityEmoji: Record<string, string> = {
    Alta: "🔴",
    Media: "🟡",
    Baja: "🔵",
  };

  let msg = `📋 *Tareas pendientes (${tasks.length}):*\n\n`;

  tasks.forEach((task, i) => {
    const emoji = priorityEmoji[task.priority] || "⚪";
    const deadline = task.deadline ? ` ⏰ ${task.deadline}` : "";
    const assignee =
      task.assignee && task.assignee !== "Sin asignar"
        ? ` → ${task.assignee}`
        : "";

    msg += `${emoji} ${i + 1}. ${task.description}${assignee}${deadline}\n`;
    msg += `   _De: ${task.source}_\n\n`;
  });

  msg += `\n💡 Responde con el número de la tarea para marcarla como completada.`;

  return msg;
}

async function sendDailyReminder(): Promise<void> {
  console.log("⏰ Ejecutando recordatorio diario...");

  try {
    const tasks = await getPendingTasks();

    // Enviar por WhatsApp
    if (config.myWhatsappNumber) {
      const message = formatTaskList(tasks);
      await sendWhatsAppMessage(config.myWhatsappNumber, message);
      console.log("📱 Recordatorio enviado por WhatsApp");
    } else {
      console.log(
        "⚠️  MY_WHATSAPP_NUMBER no configurado, saltando recordatorio WhatsApp"
      );
    }

    // Actualizar fecha de último recordatorio en Notion
    for (const task of tasks) {
      await updateTaskReminderDate(task.notionPageId);
    }

    console.log(
      `✅ Recordatorio completado. ${tasks.length} tareas pendientes.`
    );
  } catch (error) {
    console.error("❌ Error en recordatorio diario:", error);
  }
}

export function startScheduler(): void {
  const cronExpression = config.reminderCron;

  if (!cron.validate(cronExpression)) {
    console.error(`❌ Expresión cron inválida: ${cronExpression}`);
    return;
  }

  cron.schedule(cronExpression, sendDailyReminder);
  console.log(`⏰ Recordatorio diario programado: ${cronExpression}`);
}

// Exportar para ejecución manual
export { sendDailyReminder };
