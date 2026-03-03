import dotenv from "dotenv";
dotenv.config({ override: true });
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import type { ContactsFile } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`❌ Falta la variable de entorno: ${name}`);
    console.error(`   Copia .env.example a .env y configúrala`);
    process.exit(1);
  }
  return value;
}

function loadContacts(): ContactsFile {
  const path = join(ROOT, "contacts.json");
  try {
    const raw = readFileSync(path, "utf-8");
    return JSON.parse(raw);
  } catch {
    console.error(`❌ No se encontró contacts.json en ${path}`);
    process.exit(1);
  }
}

export const config = {
  anthropicApiKey: required("ANTHROPIC_API_KEY"),
  notionApiKey: required("NOTION_API_KEY"),
  notionDatabaseId: process.env.NOTION_DATABASE_ID || "",
  notionParentPageId: process.env.NOTION_PARENT_PAGE_ID || "",
  reminderCron: process.env.REMINDER_CRON || "0 9 * * *",
  myWhatsappNumber: process.env.MY_WHATSAPP_NUMBER || "",
  contacts: loadContacts(),
};
