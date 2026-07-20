import {
  parsePhoneNumber,
  isValidPhoneNumber,
  CountryCode,
  PhoneNumber,
} from 'libphonenumber-js'
import { env } from '../config/env'

export interface NormalizedPhone {
  raw: string
  e164: string
  national: string
  countryCode: string
  isMobile: boolean
  isWhatsAppCandidate: boolean
  waLink: string
}

/**
 * Intenta parsear y normalizar un número de teléfono.
 * Devuelve null si el número no es válido.
 */
export function normalizePhone(
  raw: string,
  defaultCountry: CountryCode = env.DEFAULT_PHONE_COUNTRY as CountryCode,
): NormalizedPhone | null {
  try {
    const cleaned = raw.replace(/[^\d+]/g, '')
    if (cleaned.length < 7) return null

    let parsed: PhoneNumber | null = null

    // Intentar con y sin código de país
    try {
      parsed = parsePhoneNumber(raw, defaultCountry)
    } catch {
      try {
        parsed = parsePhoneNumber(`+${cleaned}`)
      } catch {
        return null
      }
    }

    if (!parsed || !parsed.isValid()) return null

    const e164 = parsed.format('E.164')
    const national = parsed.formatNational()
    const countryCode = parsed.country ?? defaultCountry

    // Para Argentina, los móviles tienen formato +549XXXXXXXXXX
    // Los fijos tienen formato +54XXXXXXXXXX
    const isMobile = isArgentineMobile(parsed) || parsed.getType() === 'MOBILE'
    const isWhatsAppCandidate = isMobile || isArgentineWhatsAppCandidate(e164)

    // Generar link wa.me sin el símbolo +
    const waNumber = e164.replace('+', '')
    const waLink = `https://wa.me/${waNumber}`

    return {
      raw,
      e164,
      national,
      countryCode,
      isMobile,
      isWhatsAppCandidate,
      waLink,
    }
  } catch {
    return null
  }
}

/**
 * Detecta móviles argentinos considerando el prefijo 9.
 * Argentina móvil: +549XXXXXXXXXX (11 dígitos después del 54)
 */
function isArgentineMobile(parsed: PhoneNumber): boolean {
  if (parsed.country !== 'AR') return false
  const nationalNumber = parsed.nationalNumber.toString()
  // Móviles argentinos tienen el prefijo 9 + área + número
  return nationalNumber.startsWith('9') || parsed.getType() === 'MOBILE'
}

/**
 * Heurística para Argentina: números de cierta longitud son WhatsApp candidates.
 * WhatsApp en AR normalmente funciona con móviles.
 */
function isArgentineWhatsAppCandidate(e164: string): boolean {
  if (!e164.startsWith('+54')) return false
  const digits = e164.replace('+54', '')
  // +54 9 XXXX XXXXXXX = 11 dígitos (con el 9)
  // +54 11 XXXX XXXX = 10 dígitos (podría ser móvil en BA)
  return digits.length === 11 && digits.startsWith('9')
}

/**
 * Normaliza un número argentino para WhatsApp:
 * - Añade el 9 si es un móvil sin él
 * - Retorna E.164 correcto
 */
export function normalizeArgentineForWhatsApp(phone: string): string | null {
  const normalized = normalizePhone(phone, 'AR')
  if (!normalized) return null

  // Si ya tiene el 9 después del 54, está OK
  if (normalized.e164.startsWith('+549')) return normalized.e164

  // Si es fijo argentino pero parece móvil (11 dígitos sin el 9), añadimos el 9
  const withoutCountry = normalized.e164.replace('+54', '')
  if (withoutCountry.length === 10 && !withoutCountry.startsWith('9')) {
    return `+549${withoutCountry}`
  }

  return normalized.e164
}

/**
 * Valida si un string es un número de teléfono válido.
 */
export function isValidPhone(
  phone: string,
  country: CountryCode = env.DEFAULT_PHONE_COUNTRY as CountryCode,
): boolean {
  try {
    return isValidPhoneNumber(phone, country)
  } catch {
    return false
  }
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '')
}

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

/** Quita emojis del texto para el parámetro ?text= (WhatsApp Web los rompe en URLs). */
export function sanitizeMessageForWhatsAppUrl(message: string): string {
  return message
    .normalize('NFC')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Codifica texto para el parámetro ?text= de WhatsApp (UTF-8 percent-encoded). */
export function encodeWhatsAppText(text: string): string {
  return encodeURIComponent(text.normalize('NFC'))
}

/** Extrae el número de un link wa.me o api.whatsapp.com. */
export function extractPhoneFromWhatsAppUrl(url?: string | null): string | null {
  if (!url?.trim()) return null
  const decoded = decodeHtmlEntities(url.trim())
  const waMe = decoded.match(/wa\.me\/(\d+)/i)
  if (waMe?.[1]) return waMe[1]
  const api = decoded.match(/[?&]phone=(\d+)/i)
  if (api?.[1]) return api[1]
  return null
}

export function isIncompleteWhatsAppUrl(url?: string | null): boolean {
  if (!url?.trim()) return true
  const trimmed = url.trim().toLowerCase().replace(/\/+$/, '')
  if (
    trimmed === 'wa.me' ||
    trimmed === 'https://wa.me' ||
    trimmed === 'http://wa.me' ||
    trimmed === 'www.wa.me'
  ) {
    return true
  }
  if (/wa\.me\/?$/i.test(trimmed)) return true
  if (/api\.whatsapp\.com\/send\/?$/i.test(trimmed)) return true
  if (trimmed.includes('whatsapp') && !extractPhoneFromWhatsAppUrl(url)) return true
  return false
}

function buildWaMeLinkFromDigits(digits: string): string {
  return `https://wa.me/${digits}`
}

/**
 * Convierte teléfono argentino a link wa.me con prefijo 549 cuando corresponde.
 */
export function phoneToWaMeLink(phone: string): string | null {
  const cleaned = phone.replace(/[\s\-().]/g, '')
  if (!cleaned) return null

  const normalized = normalizeArgentineForWhatsApp(cleaned)
  if (normalized) {
    return buildWaMeLinkFromDigits(normalized.replace('+', ''))
  }

  let digits = digitsOnly(cleaned)
  if (digits.startsWith('54')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = digits.slice(1)
  if (digits.startsWith('15') && digits.length >= 10) {
    digits = `9${digits.slice(2)}`
  }
  if (!digits.startsWith('9') && digits.length >= 10) {
    digits = `9${digits}`
  }
  if (digits.length < 10) return null

  return buildWaMeLinkFromDigits(`54${digits}`)
}

/**
 * Resuelve un link de WhatsApp usable. Si wa.me viene sin número, usa el teléfono del lead.
 */
export function resolveWhatsAppUrl(
  whatsappUrl?: string | null,
  phone?: string | null,
  phones?: string[],
): string | undefined {
  const normalizedUrl = whatsappUrl?.trim()
    ? decodeHtmlEntities(whatsappUrl.trim())
    : undefined

  const phoneFromUrl = extractPhoneFromWhatsAppUrl(normalizedUrl)
  if (phoneFromUrl) {
    return buildWaMeLinkFromDigits(phoneFromUrl)
  }

  const phoneCandidate = phone?.trim() || phones?.find((p) => p?.trim())?.trim()
  if (isIncompleteWhatsAppUrl(normalizedUrl) && phoneCandidate) {
    return phoneToWaMeLink(phoneCandidate) ?? undefined
  }

  if (normalizedUrl && !isIncompleteWhatsAppUrl(normalizedUrl)) {
    const trimmed = normalizedUrl
    return trimmed.startsWith('http') ? trimmed.split('?')[0] : `https://${trimmed.replace(/^\/\//, '').split('?')[0]}`
  }

  if (phoneCandidate) {
    return phoneToWaMeLink(phoneCandidate) ?? undefined
  }

  return undefined
}

/**
 * Arma un link wa.me limpio con mensaje pre-cargado.
 * Siempre reconstruye la URL desde cero (sin params viejos) y omite emojis del ?text=.
 */
export function buildWhatsAppMessageUrl(
  whatsappUrl: string | null | undefined,
  phone: string | null | undefined,
  phones: string[] | undefined,
  message: string,
): string | undefined {
  const base = resolveWhatsAppUrl(whatsappUrl, phone, phones)
  if (!base) return undefined

  const digits = extractPhoneFromWhatsAppUrl(base)
  if (!digits) return base

  const trimmedMessage = message.trim()
  const chatUrl = `https://wa.me/${digits}`

  if (!trimmedMessage) {
    return chatUrl
  }

  const urlSafeMessage = sanitizeMessageForWhatsAppUrl(trimmedMessage)
  if (!urlSafeMessage) {
    return chatUrl
  }

  return `${chatUrl}?text=${encodeWhatsAppText(urlSafeMessage)}`
}
