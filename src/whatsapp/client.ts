import pkg from "whatsapp-web.js";
const { Client, LocalAuth } = pkg;
import qrcode from "qrcode-terminal";

let client: InstanceType<typeof Client> | null = null;

export function getWhatsAppClient(): InstanceType<typeof Client> {
  if (client) return client;

  client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    },
  });

  client.on("qr", (qr: string) => {
    console.log("\n📱 Escanea este código QR con WhatsApp:\n");
    qrcode.generate(qr, { small: true });
    console.log(
      "\nAbre WhatsApp → Dispositivos vinculados → Vincular dispositivo\n"
    );
  });

  client.on("ready", () => {
    console.log("✅ WhatsApp conectado y listo");
  });

  client.on("authenticated", () => {
    console.log("🔐 Sesión autenticada");
  });

  client.on("auth_failure", (msg: string) => {
    console.error("❌ Error de autenticación:", msg);
  });

  client.on("disconnected", (reason: string) => {
    console.log("⚠️  WhatsApp desconectado:", reason);
    client = null;
  });

  return client;
}

export async function sendWhatsAppMessage(
  to: string,
  message: string
): Promise<void> {
  const wa = getWhatsAppClient();
  const chatId = to.includes("@") ? to : `${to}@c.us`;
  await wa.sendMessage(chatId, message);
}
