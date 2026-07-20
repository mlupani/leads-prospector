// ── Patrones regex centralizados ──────────────────────────────────────────────

export const EMAIL_PATTERN =
  /\b[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}\b/g

// Teléfonos argentinos y genéricos internacionales
export const PHONE_PATTERN =
  /(?:\+?(?:54|1|44|34|55|52|56|57|598)\s*)?(?:\(?(?:011|0[2-9]\d{1,3})\)?[\s.\-]?)?(?:\d[\s.\-]?){6,10}\d/g

// WhatsApp links
export const WHATSAPP_LINK_PATTERN =
  /https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send|web\.whatsapp\.com\/send)[^\s"'>]*/gi

// Instagram profile
export const INSTAGRAM_URL_PATTERN =
  /https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._]{1,30}(?:\/)?/gi

// Facebook profile/page
export const FACEBOOK_URL_PATTERN =
  /https?:\/\/(?:www\.)?(?:facebook\.com|fb\.com|fb\.me)\/[^\s"'>]*/gi

// mailto: links
export const MAILTO_PATTERN = /mailto:([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi

// tel: links
export const TEL_PATTERN = /tel:([\d\s+\-().]+)/gi

/**
 * Extrae todos los emails de un bloque de texto.
 * Devuelve array deduplicado y en minúsculas.
 */
export function extractEmails(text: string): string[] {
  const matches = text.matchAll(EMAIL_PATTERN)
  const found = new Set<string>()
  for (const match of matches) {
    const email = match[0].toLowerCase().trim()
    // Filtrar falsos positivos comunes
    if (!email.endsWith('.png') && !email.endsWith('.jpg') && !email.endsWith('.gif')) {
      found.add(email)
    }
  }
  return Array.from(found)
}

/**
 * Extrae teléfonos crudos de un bloque de texto.
 * La normalización se hace en phoneUtils.
 */
export function extractRawPhones(text: string): string[] {
  const matches = text.matchAll(PHONE_PATTERN)
  const found = new Set<string>()
  for (const match of matches) {
    const raw = match[0].trim()
    if (raw.replace(/\D/g, '').length >= 7) {
      found.add(raw)
    }
  }
  return Array.from(found)
}

/**
 * Extrae links de WhatsApp de un bloque de texto/HTML.
 */
export function extractWhatsAppLinks(text: string): string[] {
  const matches = text.matchAll(WHATSAPP_LINK_PATTERN)
  const found = new Set<string>()
  for (const match of matches) {
    found.add(match[0].trim())
  }
  return Array.from(found)
}

/**
 * Extrae la URL de Instagram de un bloque de texto/HTML.
 */
export function extractInstagramUrl(text: string): string | undefined {
  INSTAGRAM_URL_PATTERN.lastIndex = 0
  const match = INSTAGRAM_URL_PATTERN.exec(text)
  return match?.[0]
}

/**
 * Extrae emails de atributos mailto: en HTML.
 */
export function extractMailtoEmails(html: string): string[] {
  const found = new Set<string>()
  const matches = html.matchAll(MAILTO_PATTERN)
  for (const match of matches) {
    if (match[1]) found.add(match[1].toLowerCase().trim())
  }
  return Array.from(found)
}

/**
 * Extrae teléfonos de atributos tel: en HTML.
 */
export function extractTelLinks(html: string): string[] {
  const found = new Set<string>()
  const matches = html.matchAll(TEL_PATTERN)
  for (const match of matches) {
    if (match[1]) found.add(match[1].trim())
  }
  return Array.from(found)
}
