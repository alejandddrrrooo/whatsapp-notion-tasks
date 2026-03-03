import dotenv from "dotenv";
dotenv.config({ override: true });
import { Client } from "@notionhq/client";

const notion = new Client({ auth: process.env.NOTION_API_KEY! });
const DATA_SOURCE_DB_ID = "2eb1bee8-cf92-8057-a245-e39dc7193424";

// IDs de páginas que existían ANTES del scan (no borrar)
const PRE_EXISTING_IDS = new Set([
  "2ed1bee8-cf92-80d8-ab15-c4fe98bb5e7f", // Artículo Deep Research athlete top performers
  "2fa1bee8-cf92-80aa-99ac-f70c36ddaa2f", // Deep research
  "2fa1bee8-cf92-80f5-b2a0-d5f72daaf41a", // Deep research | Compensación top performers
  "2fa1bee8-cf92-80ea-b3f8-fc74ec125fb2", // Deep research | Agentes McKinsey
  "3021bee8-cf92-807e-828e-de414d271d07", // VC moguls
  "30a1bee8-cf92-8074-a03f-d7d974dc4d20", // Deep Research | AI will erase us all
  "2ed1bee8-cf92-816d-9236-c5a5ecb56df3", // Artículo K-Shaped Economy (approximate)
]);

async function cleanup() {
  console.log("🗑️  Limpiando tareas creadas por el scan anterior...\n");

  let archived = 0;
  let startCursor: string | undefined = undefined;

  while (true) {
    const response = await notion.databases.query({
      database_id: DATA_SOURCE_DB_ID,
      start_cursor: startCursor,
      page_size: 100,
    });

    for (const page of response.results) {
      if (PRE_EXISTING_IDS.has(page.id)) {
        const title = (page as any).properties?.Name?.title?.[0]?.plain_text || "?";
        console.log(`   ⏭️  Conservando: ${title}`);
        continue;
      }

      // Archive (trash) the page
      const title = (page as any).properties?.Name?.title?.[0]?.plain_text || "?";
      await notion.pages.update({
        page_id: page.id,
        archived: true,
      });
      archived++;
      console.log(`   🗑️  Eliminada: ${title}`);
    }

    if (!response.has_more) break;
    startCursor = response.next_cursor ?? undefined;
  }

  console.log(`\n✅ ${archived} tareas eliminadas.`);
}

cleanup().catch((err) => {
  console.error("❌ Error:", err);
  process.exit(1);
});
