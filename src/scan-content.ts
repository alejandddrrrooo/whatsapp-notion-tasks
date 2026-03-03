import { getWhatsAppClient } from "./whatsapp/client.js";
import { config } from "./config.js";
import Anthropic from "@anthropic-ai/sdk";
import { Client } from "@notionhq/client";

const BATCH_SIZE = 100;
const DELAY_MS = 600;

// Máximo de mensajes entre dos candidatos para considerarlos del mismo grupo
const GROUP_GAP = 8;

const notion = new Client({ auth: config.notionApiKey });
const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

// Database ID de "Bilbaos Substack" (la base de datos inline)
const DATA_SOURCE_DB_ID = "2eb1bee8-cf92-8057-a245-e39dc7193424";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Pre-filtro: solo mensajes que hablen de contenido
function isContentRelated(msg: string): boolean {
  const lower = msg.toLowerCase();
  const keywords = [
    "deep research",
    "substack",
    "artículo",
    "articulo",
    "texto sobre",
    "texto de",
    "escribir sobre",
    "escribir un",
    "armar un",
    "instagram.com",
    "tiktok.com",
    "x.com",
    "twitter.com",
    "substack.com",
    "linkedin.com",
    "reel",
    "post de linkedin",
    "carrusel",
    "script",
  ];
  return keywords.some((kw) => lower.includes(kw));
}

interface MessageGroup {
  /** Los mensajes candidatos (content-related) del grupo */
  candidateMessages: any[];
  /** Todos los mensajes del rango (para contexto), incluyendo los propios */
  contextMessages: any[];
  /** Índices en allMessages del primer y último candidato */
  firstIdx: number;
  lastIdx: number;
}

/**
 * Agrupa mensajes candidatos consecutivos (cercanos en la timeline).
 * Si dos candidatos están separados por más de GROUP_GAP mensajes,
 * se consideran grupos distintos.
 */
function groupConsecutiveMessages(
  allMessages: any[],
  candidateSet: Set<any>
): MessageGroup[] {
  const groups: MessageGroup[] = [];
  let currentCandidates: any[] = [];
  let currentFirstIdx = -1;
  let lastCandidateIdx = -999;

  for (let i = 0; i < allMessages.length; i++) {
    const msg = allMessages[i];
    if (!candidateSet.has(msg)) continue;

    // Si este candidato está lejos del anterior, cerrar grupo actual
    if (currentCandidates.length > 0 && i - lastCandidateIdx > GROUP_GAP) {
      // Cerrar grupo: contexto = desde 2 antes del primero hasta 2 después del último
      const ctxStart = Math.max(0, currentFirstIdx - 2);
      const ctxEnd = Math.min(allMessages.length, lastCandidateIdx + 3);
      groups.push({
        candidateMessages: [...currentCandidates],
        contextMessages: allMessages.slice(ctxStart, ctxEnd),
        firstIdx: currentFirstIdx,
        lastIdx: lastCandidateIdx,
      });
      currentCandidates = [];
    }

    if (currentCandidates.length === 0) {
      currentFirstIdx = i;
    }
    currentCandidates.push(msg);
    lastCandidateIdx = i;
  }

  // Cerrar último grupo
  if (currentCandidates.length > 0) {
    const ctxStart = Math.max(0, currentFirstIdx - 2);
    const ctxEnd = Math.min(allMessages.length, lastCandidateIdx + 3);
    groups.push({
      candidateMessages: [...currentCandidates],
      contextMessages: allMessages.slice(ctxStart, ctxEnd),
      firstIdx: currentFirstIdx,
      lastIdx: lastCandidateIdx,
    });
  }

  return groups;
}

const SYSTEM_PROMPT = `Eres un detector de tareas de CREACIÓN DE CONTENIDO en conversaciones de WhatsApp.

Te voy a dar un BLOQUE de mensajes consecutivos de una conversación. Estos mensajes pueden referirse a UNA o VARIAS tareas de contenido distintas.

SOLO detectas estos tipos de tareas:
1. Deep research — investigaciones profundas sobre un tema específico
2. Artículos/textos de Substack — artículos que se deben escribir o publicar
3. Contenido derivado de enlaces — cuando alguien comparte un link de Instagram, TikTok, X.com, LinkedIn o Substack y pide hacer algo con él (artículo, reel, post, script, etc.)

NO detectes:
- Tareas operativas (llamar, grabar, coordinar horarios, enviar algo, dar acceso, mandar gratis)
- Conversación casual o preguntas
- Cosas que ya pasaron o ya están hechas
- Tareas de gestión (backlog, Google Sheets, zoom, etc.)
- Estrategias generales sin una pieza de contenido específica
- Mensajes que solo comparten links sin pedir crear algo específico

IMPORTANTE:
- Si varios mensajes se refieren al MISMO tema/contenido (ej: "hacer artículo de velocidad y precisión" + link de Instagram sobre lo mismo + "linkear al libro"), AGRÚPALOS como UNA SOLA tarea.
- Si hay mensajes sobre temas DISTINTOS, crea tareas separadas.
- Sé conciso en los títulos.

Responde SIEMPRE en JSON:
{
  "tasks": [
    {
      "title": "Título corto y claro",
      "type": "deep_research" | "articulo_substack" | "post_linkedin" | "reel_instagram" | "script_video" | "otro_contenido",
      "description": "Descripción breve de qué se debe crear",
      "sourceUrl": "URL principal de referencia si hay una, o null",
      "status": "Not started"
    }
  ]
}

Si NO hay tareas de contenido en el bloque: {"tasks": []}`;

async function fetchExistingTitles(): Promise<string[]> {
  const titles: string[] = [];
  let startCursor: string | undefined = undefined;

  while (true) {
    const response = await notion.databases.query({
      database_id: DATA_SOURCE_DB_ID,
      start_cursor: startCursor,
      page_size: 100,
    });

    for (const page of response.results) {
      const titleProp = (page as any).properties?.Name?.title;
      if (titleProp?.[0]?.plain_text) {
        titles.push(titleProp[0].plain_text);
      }
    }

    if (!response.has_more) break;
    startCursor = response.next_cursor ?? undefined;
  }

  return titles;
}

function isDuplicate(title: string, existingTitles: string[]): boolean {
  const lower = title.toLowerCase();
  return existingTitles.some(
    (existing) =>
      existing.toLowerCase().includes(lower) ||
      lower.includes(existing.toLowerCase()) ||
      // Fuzzy: si comparten más de 3 palabras largas
      existing
        .toLowerCase()
        .split(" ")
        .filter((w) => w.length > 3 && lower.includes(w)).length >= 3
  );
}

async function analyzeGroup(
  group: MessageGroup,
  contactName: string
) {
  const contextStr = group.contextMessages
    .map((m: any) => `${m.fromMe ? "Yo" : contactName}: ${m.body || "[media]"}`)
    .join("\n");

  const messagesStr = group.candidateMessages
    .map((m: any) => `"${m.body}"`)
    .join("\n\n");

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 800,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Contacto: ${contactName}\n\nContexto completo de la conversación:\n${contextStr}\n\nMensajes a analizar (bloque de ${group.candidateMessages.length} mensajes relacionados con contenido):\n${messagesStr}`,
      },
    ],
  });

  const text =
    response.content[0].type === "text" ? response.content[0].text : "";
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return [];

  const parsed = JSON.parse(jsonMatch[0]);
  return parsed.tasks || [];
}

async function createNotionPage(
  task: any,
  originalMessages: string[],
  timestamp: Date
) {
  const combinedOriginal = originalMessages
    .map((m, i) => `${i + 1}. "${m.substring(0, 500)}"`)
    .join("\n");

  await notion.pages.create({
    parent: { database_id: DATA_SOURCE_DB_ID },
    properties: {
      Name: { title: [{ text: { content: task.title } }] },
      Status: { status: { name: task.status || "Not started" } },
    },
    children: [
      {
        object: "block" as const,
        type: "callout" as const,
        callout: {
          icon: { type: "emoji" as const, emoji: "📝" as const },
          rich_text: [
            { type: "text" as const, text: { content: task.description } },
          ],
        },
      },
      ...(task.sourceUrl
        ? [
            {
              object: "block" as const,
              type: "bookmark" as const,
              bookmark: { url: task.sourceUrl },
            },
          ]
        : []),
      {
        object: "block" as const,
        type: "quote" as const,
        quote: {
          rich_text: [
            {
              type: "text" as const,
              text: {
                content: `Mensajes originales (${timestamp.toLocaleDateString("es")}):\n${combinedOriginal.substring(0, 1900)}`,
              },
            },
          ],
        },
      },
    ],
  });
}

async function scanContent() {
  console.log("🔍 Escaneo de CONTENIDO (v2 — con agrupación)\n");

  // 1. Cargar títulos existentes de Notion
  console.log("📋 Cargando títulos existentes de Notion...");
  const existingTitles = await fetchExistingTitles();
  console.log(`   ${existingTitles.length} páginas existentes\n`);

  // 2. Conectar WhatsApp
  const client = getWhatsAppClient();

  client.on("ready", async () => {
    try {
      for (const contact of config.contacts.contacts) {
        console.log(`📱 Chat: ${contact.name} (${contact.id})\n`);

        const chat = await client.getChatById(contact.id);
        let allMessages: any[] = [];
        let previousCount = -1;

        while (allMessages.length !== previousCount) {
          previousCount = allMessages.length;
          allMessages = await chat.fetchMessages({
            limit: allMessages.length + BATCH_SIZE,
          });
          console.log(`   ${allMessages.length} mensajes cargados...`);
        }

        console.log(`   Total: ${allMessages.length} mensajes\n`);

        // Pre-filtro
        const candidateSet = new Set(
          allMessages.filter(
            (m: any) =>
              !m.fromMe &&
              m.body &&
              m.body.trim().length > 10 &&
              isContentRelated(m.body)
          )
        );

        console.log(
          `   ${candidateSet.size} mensajes relacionados con contenido\n`
        );

        // Agrupar mensajes consecutivos
        const groups = groupConsecutiveMessages(allMessages, candidateSet);
        console.log(
          `   ${groups.length} grupos de mensajes (de ${candidateSet.size} candidatos)\n`
        );

        let created = 0;
        let duplicates = 0;
        let skipped = 0;

        for (let i = 0; i < groups.length; i++) {
          const group = groups[i];
          const progress = `[${i + 1}/${groups.length}]`;
          const preview = group.candidateMessages[0].body.substring(0, 60);

          console.log(
            `\n   ${progress} Grupo de ${group.candidateMessages.length} msg(s): "${preview}..."`
          );

          const tasks = await analyzeGroup(group, contact.name);

          if (tasks.length === 0) {
            console.log(`   ⬜ No es tarea de contenido`);
            skipped++;
          }

          for (const task of tasks) {
            if (isDuplicate(task.title, existingTitles)) {
              console.log(`   ⏭️  DUPLICADO: ${task.title}`);
              duplicates++;
            } else {
              const ts = new Date(
                group.candidateMessages[0].timestamp * 1000
              );
              const originalTexts = group.candidateMessages.map(
                (m: any) => m.body || ""
              );
              await createNotionPage(task, originalTexts, ts);
              created++;
              // Agregar al listado para evitar duplicados en el mismo scan
              existingTitles.push(task.title);
              console.log(`   ✅ ${task.type}: ${task.title}`);
            }
          }

          await sleep(DELAY_MS);
        }

        console.log(
          `\n📊 Resumen: ${created} tareas creadas, ${duplicates} duplicados, ${skipped} grupos sin tareas`
        );
      }

      console.log("\n🎉 Escaneo completo.");
      process.exit(0);
    } catch (error) {
      console.error("❌ Error:", error);
      process.exit(1);
    }
  });

  await client.initialize();
}

scanContent().catch((err) => {
  console.error("❌ Error fatal:", err);
  process.exit(1);
});
