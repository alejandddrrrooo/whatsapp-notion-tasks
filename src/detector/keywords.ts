const TASK_KEYWORDS = [
  // Compromisos directos
  "pendiente",
  "tarea",
  "hay que",
  "tenemos que",
  "necesito que",
  "podrías",
  "podrias",
  "por favor",
  "te pido",
  "te encargo",
  "encárgate",
  "encargate",

  // Recordatorios
  "recordar",
  "no olvidar",
  "no te olvides",
  "acuérdate",
  "acuerdate",
  "recuérdame",
  "recuerdame",

  // Plazos
  "para el lunes",
  "para el martes",
  "para el miércoles",
  "para el jueves",
  "para el viernes",
  "para mañana",
  "para hoy",
  "esta semana",
  "antes del",
  "deadline",
  "fecha límite",
  "urgente",

  // Envíos y entregas
  "te mando",
  "te envío",
  "te envio",
  "te lo paso",
  "te lo mando",
  "mandame",
  "mándame",
  "envíame",
  "enviame",
  "pasame",
  "pásame",

  // Acciones
  "hacer",
  "completar",
  "terminar",
  "revisar",
  "confirmar",
  "agendar",
  "programar",
  "organizar",
  "preparar",
  "enviar",
  "mandar",
  "llamar",
  "contactar",
  "coordinar",
  "actualizar",

  // Preguntas de seguimiento
  "ya lo hiciste",
  "cómo va",
  "como va",
  "avísame",
  "avisame",
  "quedó pendiente",
  "quedo pendiente",
  "falta",
];

export function matchesKeywords(message: string): boolean {
  const lower = message.toLowerCase();
  return TASK_KEYWORDS.some((keyword) => lower.includes(keyword));
}
