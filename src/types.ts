export interface Task {
  /** Descripción clara de la tarea */
  description: string;
  /** Quién debe realizar la tarea */
  assignee: string;
  /** De qué chat/contacto proviene */
  source: string;
  /** Fecha límite si se detectó */
  deadline: string | null;
  /** Prioridad estimada */
  priority: "Alta" | "Media" | "Baja";
  /** Mensaje original de WhatsApp */
  originalMessage: string;
  /** Timestamp del mensaje */
  timestamp: Date;
}

export interface NotionTask extends Task {
  /** ID de la página en Notion */
  notionPageId: string;
  /** Estado de la tarea */
  status: "Pendiente" | "En progreso" | "Completada";
  /** Fecha en que se detectó */
  detectedAt: Date;
  /** Fecha del último recordatorio */
  lastReminderAt: Date | null;
}

export interface ContactConfig {
  id: string;
  name: string;
  type: "individual";
}

export interface GroupConfig {
  name: string;
  type: "group";
}

export interface ContactsFile {
  description: string;
  contacts: ContactConfig[];
  groups: GroupConfig[];
}

export interface AIAnalysisResult {
  isTask: boolean;
  task: Task | null;
}
