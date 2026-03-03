import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";
import type { AIAnalysisResult, Task } from "../types.js";

const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

const SYSTEM_PROMPT = `Eres un asistente que analiza mensajes de WhatsApp para detectar tareas pendientes.

Tu trabajo es determinar si un mensaje contiene una tarea, compromiso, pedido o acción que alguien debe realizar.

IMPORTANTE:
- Solo detecta tareas REALES y ACCIONABLES (no saludos, chistes, conversación casual)
- Una tarea debe tener una acción clara que alguien debe hacer
- "Nos vemos mañana" NO es una tarea
- "Mándame el informe mañana" SÍ es una tarea
- "Hay que revisar el presupuesto antes del viernes" SÍ es una tarea

Responde SIEMPRE en JSON con este formato exacto:
{
  "isTask": true/false,
  "task": {
    "description": "Descripción clara y concisa de la tarea",
    "assignee": "Quién debe hacerla (si no está claro, pon 'Sin asignar')",
    "deadline": "Fecha límite en formato YYYY-MM-DD o null si no se menciona",
    "priority": "Alta|Media|Baja"
  }
}

Si NO es una tarea, responde: {"isTask": false, "task": null}`;

export async function analyzeWithAI(
  message: string,
  context: string,
  contactName: string
): Promise<AIAnalysisResult> {
  try {
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 500,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Contacto: ${contactName}\n\nContexto reciente del chat:\n${context}\n\nMensaje a analizar:\n"${message}"\n\n¿Este mensaje contiene una tarea pendiente?`,
        },
      ],
    });

    const text =
      response.content[0].type === "text" ? response.content[0].text : "";

    // Extraer JSON de la respuesta
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error("⚠️  Respuesta de IA sin JSON válido:", text);
      return { isTask: false, task: null };
    }

    const parsed = JSON.parse(jsonMatch[0]);

    if (!parsed.isTask || !parsed.task) {
      return { isTask: false, task: null };
    }

    const task: Task = {
      description: parsed.task.description,
      assignee: parsed.task.assignee || "Sin asignar",
      source: contactName,
      deadline: parsed.task.deadline || null,
      priority: parsed.task.priority || "Media",
      originalMessage: message,
      timestamp: new Date(),
    };

    return { isTask: true, task };
  } catch (error) {
    console.error("❌ Error en análisis con IA:", error);
    return { isTask: false, task: null };
  }
}
