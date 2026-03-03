import { getWhatsAppClient } from "./whatsapp/client.js";
import { config } from "./config.js";
import Anthropic from "@anthropic-ai/sdk";
import { Client } from "@notionhq/client";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

// ── Cargar scan-config.json ──────────────────────────────────────────
interface ScanConfig {
  notionDatabaseId: string;
  keywords: string[];
  groupGap: number;
  systemPrompt: string;
}

function loadScanConfig(): ScanConfig {
  const path = join(ROOT, "scan-config.json");
  try {
    const raw = readFileSync(path, "utf-8");
    const parsed = JSON.parse(raw);

    if (!parsed.notionDatabaseId || parsed.notionDatabaseId.includes("TU_DATABASE")) {
      console.error("❌ Configura notionDatabaseId en scan-config.json");
      process.exit(1);
    }
    if (!parsed.keywords?.length) {
      console.error("❌ Agrega al menos un keyword en scan-config.json");
      process.exit(1);
    }
    if (!parsed.systemPrompt) {
      console.error("❌ Falta systemPrompt en scan-config.json");
      process.exit(1);
    }

    return {
      notionDatabaseId: parsed.notionDatabaseId,
      keywords: parsed.keywords,
      groupGap: parsed.groupGap || 8,
      systemPrompt: parsed.systemPrompt,
    };
  } catch (err: any) {
    if (err.code === "ENOENT") {
      console.error("❌ No se encontró scan-config.json");
      console.error("   Copia scan-config.example.json → scan-config.json y personalízalo.");
    } else {
      console.error("❌ Error leyendo scan-config.json:", err.message);
    }
    process.exit(1);
  }
}

const scanConfig = loadScanConfig();

// ── Setup ────────────────────────────────────────────────────────────
const BATCH_SIZE = 100;
const DELAY_MS = 600;

const notion = new Client({ auth: config.notionApiKey });
const anthropic = new Anthropic({ apiKey: config.anthropicApiKey });

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ── Pre-filtro por keywords del config ───────────────────────────────
function matchesKeywords(msg: string): boolean {
  const lower = msg.toLowerCase();
  return scanConfig.keywords.some((kw) => lower.includes(kw.toLowerCase()));
}

// ── Agrupación de mensajes ───────────────────────────────────────────
interface MessageGroup {
  candidateMessages: any[];
  contextMessages: any[];
  firstIdx: number;
  lastIdx: number;
}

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

    if (currentCandidates.length > 0 && i - lastCandidateIdx > scanConfig.groupGap) {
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

// ── Notion: títulos existentes ───────────────────────────────────────
async function fetchExistingTitles(): Promise<string[]> {
  const titles: string[] = [];
  let startCursor: string | undefined = undefined;

  while (true) {
    const response = await notion.databases.query({
      database_id: scanConfig.notionDatabaseId,
      start_cursor: startCursor,
      page_size: 100,
    });

    for (const page of response.results) {
      const props = (page as any).properties;
      // Buscar la primera propiedad tipo title
      for (const key of Object.keys(props)) {
        if (props[key]?.title?.[0]?.plain_text) {
          titles.push(props[key].title[0].plain_text);
          break;
        }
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
      existing
        .toLowerCase()
        .split(" ")
        .filter((w) => w.length > 3 && lower.includes(w)).length >= 3
  );
}

// ── Análisis con Claude ──────────────────────────────────────────────
async function analyzeGroup(group: MessageGroup, contactName: string) {
  const contextStr = group.contextMessages
    .map((m: any) => `${m.fromMe ? "Yo" : contactName}: ${m.body || "[media]"}`)
    .join("\n");

  const messagesStr = group.candidateMessages
    .map((m: any) => `"${m.body}"`)
    .join("\n\n");

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 800,
    system: scanConfig.systemPrompt,
    messages: [
      {
        role: "user",
        content: `Contacto: ${contactName}\n\nContexto completo de la conversación:\n${contextStr}\n\nMensajes a analizar (bloque de ${group.candidateMessages.length} mensajes):\n${messagesStr}`,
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

// ── Crear página en Notion ───────────────────────────────────────────
async function createNotionPage(
  task: any,
  originalMessages: string[],
  timestamp: Date
) {
  const combinedOriginal = originalMessages
    .map((m, i) => `${i + 1}. "${m.substring(0, 500)}"`)
    .join("\n");

  await notion.pages.create({
    parent: { database_id: scanConfig.notionDatabaseId },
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

// ── Scan principal ───────────────────────────────────────────────────
async function scanContent() {
  console.log("🔍 Escaneo personalizado (v3 — configurable)\n");
  console.log(`   📂 Config: scan-config.json`);
  console.log(`   🔑 Keywords: ${scanConfig.keywords.length}`);
  console.log(`   📊 Group gap: ${scanConfig.groupGap}\n`);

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
              matchesKeywords(m.body)
          )
        );

        console.log(
          `   ${candidateSet.size} mensajes filtrados por keywords\n`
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
            console.log(`   ⬜ No es tarea relevante`);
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
