# WhatsApp → Notion Task Assistant

Asistente que escanea conversaciones de WhatsApp y extrae tareas a Notion usando Claude AI. **Cada persona configura qu&eacute; tipo de tareas detectar** seg&uacute;n su rol: contenido, partnerships, ventas, experimentos, etc.

## Qu&eacute; hace

1. **Escaneo hist&oacute;rico** (`scan-content`) — Lee todo el historial de un chat, agrupa mensajes consecutivos sobre el mismo tema, y detecta tareas usando Claude con un prompt **personalizable**.
2. **Listener en tiempo real** (`dev`) — Escucha nuevos mensajes entrantes y detecta tareas autom&aacute;ticamente.
3. **Recordatorio diario** (`reminder`) — Env&iacute;a un resumen de tareas pendientes por WhatsApp.

### Ejemplos de uso por rol
- **Contenido**: deep research, art&iacute;culos de Substack, scripts de reel, posts de LinkedIn
- **Partnerships**: contactar partners, intros, follow-ups, deals
- **Ventas**: experimentos de pricing, campa&ntilde;as, outbound, demos
- **Cualquier otro**: configura tu propio prompt y keywords

---

## Setup (por persona)

Cada miembro del equipo debe seguir estos pasos con sus propias credenciales.

### Pre-requisitos

- [Node.js](https://nodejs.org/) v18+
- Una cuenta de [Anthropic](https://console.anthropic.com) con acceso a la API
- Una [integraci&oacute;n de Notion](https://www.notion.so/my-integrations) con permisos de lectura/escritura
- WhatsApp activo en tu tel&eacute;fono

### 1. Clonar el repo

```bash
git clone https://github.com/TU_ORG/whatsapp-notion-tasks.git
cd whatsapp-notion-tasks
npm install
```

### 2. Configurar variables de entorno

```bash
cp .env.example .env
```

Edita `.env` con tus credenciales:

| Variable | Qu&eacute; es | D&oacute;nde conseguirla |
|---|---|---|
| `ANTHROPIC_API_KEY` | API key de Claude | [console.anthropic.com](https://console.anthropic.com) |
| `NOTION_API_KEY` | Token de integraci&oacute;n Notion | [notion.so/my-integrations](https://www.notion.so/my-integrations) |
| `NOTION_DATABASE_ID` | ID de tu base de datos destino | URL de la base de datos en Notion (el UUID) |
| `NOTION_PARENT_PAGE_ID` | P&aacute;gina padre (si no tienes DB a&uacute;n) | URL de la p&aacute;gina en Notion |
| `MY_WHATSAPP_NUMBER` | Tu n&uacute;mero para recordatorios | Formato: c&oacute;digo de pa&iacute;s + n&uacute;mero (ej: `573112120117`) |

### 3. Configurar contacto

```bash
cp contacts.example.json contacts.json
```

Edita `contacts.json` con el n&uacute;mero de Andr&eacute;s:

```json
{
  "contacts": [
    {
      "id": "16506860420@c.us",
      "name": "Bilbao",
      "type": "individual"
    }
  ],
  "groups": []
}
```

> El formato del ID es: `{c&oacute;digo_pa&iacute;s}{n&uacute;mero}@c.us`

### 4. Configurar detecci&oacute;n (scan-config.json)

```bash
cp scan-config.example.json scan-config.json
```

Este archivo controla **qu&eacute; tipo de tareas detectar**. Tiene 3 campos clave:

| Campo | Qu&eacute; es |
|---|---|
| `keywords` | Palabras clave para pre-filtrar mensajes (ahorra llamadas a la API) |
| `systemPrompt` | El prompt de Claude que define qu&eacute; tareas detectar y c&oacute;mo clasificarlas |
| `notionDatabaseId` | ID de la base de datos Notion donde crear las tareas |

Hay ejemplos listos para copiar en `examples/`:
- `scan-config-partnerships.json` — para partnerships y desarrollo de negocio
- `scan-config-sales.json` — para ventas y experimentos de crecimiento

O personaliza el tuyo ajustando el prompt y los keywords.

### 6. Vincular WhatsApp

La primera vez que ejecutes cualquier comando, aparecer&aacute; un c&oacute;digo QR en la terminal:

```bash
npm run scan-content
```

1. Abre WhatsApp en tu tel&eacute;fono
2. Ve a **Ajustes → Dispositivos vinculados → Vincular dispositivo**
3. Escanea el QR de la terminal

La sesi&oacute;n se guarda localmente en `.wwebjs_auth/` (no se sube al repo).

### 7. Configurar Notion

1. Crea una [integraci&oacute;n interna](https://www.notion.so/my-integrations) en Notion
2. Dale permisos de **lectura y escritura**
3. En tu p&aacute;gina/base de datos de Notion, haz clic en `...` → **Conexiones** → agrega tu integraci&oacute;n

La base de datos destino debe tener al menos estas columnas:

| Columna | Tipo |
|---|---|
| `Name` | Title |
| `Status` | Status (`Not started`, `In progress`, `Done`) |

Si usas `scan-content`, las tareas se crean con un callout (descripci&oacute;n), bookmark (URL fuente si existe), y quote (mensajes originales).

---

## Uso

### Escaneo de contenido (recomendado)

Escanea el historial completo y crea tareas en Notion:

```bash
npm run scan-content
```

Esto:
- Carga todos los mensajes del chat con Andr&eacute;s
- Filtra solo mensajes relacionados con contenido (keywords)
- **Agrupa mensajes consecutivos** sobre el mismo tema (no crea duplicados)
- Usa Claude para detectar tareas de contenido
- Compara con lo que ya existe en Notion para evitar duplicados
- Crea las tareas nuevas en la base de datos

### Listener en tiempo real

Escucha mensajes nuevos y detecta tareas al vuelo:

```bash
npm run dev
```

### Recordatorio diario

Env&iacute;a un resumen de tareas pendientes por WhatsApp:

```bash
npm run reminder
```

### Limpiar scan anterior

Si necesitas borrar las tareas creadas por un scan y re-ejecutar:

```bash
npm run cleanup
npm run scan-content
```

> **Importante**: Edita `src/cleanup-scan.ts` y agrega los IDs de las p&aacute;ginas que quieres conservar en `PRE_EXISTING_IDS` antes de ejecutar cleanup.

---

## Estructura del proyecto

```
src/
├── config.ts                 # Variables de entorno y configuraci&oacute;n
├── types.ts                  # TypeScript interfaces
├── index.ts                  # Listener en tiempo real (entry point)
├── scan-content.ts           # Escaneo hist&oacute;rico con agrupaci&oacute;n
├── scan-history.ts           # Escaneo hist&oacute;rico gen&eacute;rico (todas las tareas)
├── cleanup-scan.ts           # Limpiar tareas de scan anterior
├── whatsapp/
│   ├── client.ts             # Cliente WhatsApp Web
│   └── listener.ts           # Listener de mensajes
├── detector/
│   ├── keywords.ts           # Pre-filtro por palabras clave
│   └── ai-analyzer.ts        # An&aacute;lisis con Claude
├── notion/
│   ├── client.ts             # Cliente Notion
│   ├── database.ts           # Creaci&oacute;n/gesti&oacute;n de base de datos
│   └── tasks.ts              # CRUD de tareas
└── scheduler/
    ├── daily-reminder.ts     # L&oacute;gica del recordatorio
    └── run-once.ts           # Ejecuci&oacute;n manual del recordatorio
```

## Personalizar la detecci&oacute;n

Todo se configura en `scan-config.json` (no hace falta tocar c&oacute;digo):

### Keywords
Los `keywords` son el pre-filtro r&aacute;pido. Solo los mensajes que contienen al menos un keyword pasan al an&aacute;lisis con Claude. Esto ahorra costos de API (de ~2000 mensajes, solo ~100-150 se env&iacute;an a Claude).

### System Prompt
El `systemPrompt` define qu&eacute; tareas detectar. Ac&aacute; es donde cada persona adapta la herramienta a su rol. El prompt debe:
1. Describir los tipos de tareas a detectar
2. Listar lo que NO debe detectar
3. Definir el formato JSON de respuesta

Ver `examples/` para plantillas de partnerships, ventas, etc.

### Group Gap
`groupGap` controla cu&aacute;ntos mensajes de separaci&oacute;n entre dos candidatos se permite antes de considerarlos grupos distintos. Default: 8. Esto evita que 5 mensajes sobre el mismo tema generen 5 tareas — se consolidan en una sola.

---

## Tech stack

- **Runtime**: Node.js + TypeScript (ESM)
- **WhatsApp**: [whatsapp-web.js](https://github.com/pedroslopez/whatsapp-web.js) + Puppeteer
- **AI**: [Anthropic Claude](https://docs.anthropic.com) (`claude-sonnet-4-20250514`)
- **Notion**: [@notionhq/client](https://github.com/makenotion/notion-sdk-js)
- **Cron**: node-cron (recordatorios)
