import { env } from '../config/env'
import { logger } from '../config/logger'
import { normalizePhone, normalizeArgentineForWhatsApp } from '../utils/phone'
import { generateDedupKey } from '../utils/dedup'
import { deduplicateArray } from '../utils/dedup'
import type { RawLead, EnrichedLead, PreferredChannel, LeadPriority } from '../types/lead'
import type { WebEnrichment } from '../types/lead'

export class LeadScoringService {
  /**
   * Convierte un RawLead en un EnrichedLead con datos de scoring.
   * Combina los datos base con el enriquecimiento web.
   */
  scoreAndEnrich(raw: RawLead, webEnrichment?: WebEnrichment): EnrichedLead {
    const dedupKey = generateDedupKey(raw)

    // Normalizar teléfono principal
    const phoneInfo = raw.phone ? normalizePhone(raw.phone) : null
    const phoneNormalized = phoneInfo?.e164

    // Para Argentina, intentar normalizar para WhatsApp
    const waPhone =
      raw.phone && raw.phone.includes('+54')
        ? normalizeArgentineForWhatsApp(raw.phone)
        : phoneNormalized

    const isWhatsAppCandidate =
      phoneInfo?.isWhatsAppCandidate ??
      (waPhone?.startsWith('+549') ?? false)

    const waLink = waPhone ? `https://wa.me/${waPhone.replace('+', '')}` : undefined

    // Consolidar emails desde múltiples fuentes
    const emailsFromWeb = webEnrichment?.emails ?? []
    const emails = deduplicateArray(emailsFromWeb)

    // Instagram
    const instagramUrl =
      webEnrichment?.instagramUrl ??
      webEnrichment?.facebookUrl // fallback a FB como signal

    // Determinar canal preferido y prioridad
    const { preferredChannel, priority } = this.determineChannelAndPriority(
      !!phoneNormalized,
      isWhatsAppCandidate,
      emails.length > 0,
    )

    logger.debug(
      { name: raw.name, preferredChannel, priority, isWhatsAppCandidate },
      'Lead scoring calculado',
    )

    return {
      ...raw,
      phoneNormalized: phoneNormalized ?? undefined,
      isWhatsAppCandidate,
      waLink,
      emails,
      instagramUrl,
      webEnrichment,
      preferredChannel,
      priority,
      dedupKey,
      enrichedAt: new Date().toISOString(),
    }
  }

  /**
   * Determina el canal preferido y la prioridad del lead.
   *
   * Prioridad 1 (high): tiene teléfono/WhatsApp
   * Prioridad 2 (medium): no tiene teléfono, pero sí email
   * Prioridad 3 (low): no tiene ninguno
   */
  private determineChannelAndPriority(
    hasPhone: boolean,
    isWhatsAppCandidate: boolean,
    hasEmail: boolean,
  ): { preferredChannel: PreferredChannel; priority: LeadPriority } {
    const priority = env.CONTACT_PRIORITY

    if (hasPhone && isWhatsAppCandidate) {
      if (priority === 'email_first' && hasEmail) {
        return { preferredChannel: 'email', priority: 'high' }
      }
      return { preferredChannel: 'whatsapp', priority: 'high' }
    }

    if (hasPhone && !isWhatsAppCandidate) {
      if (hasEmail && priority === 'email_first') {
        return { preferredChannel: 'email', priority: 'high' }
      }
      // Teléfono fijo: no ideal para WA, pero sí para email si lo hay
      if (hasEmail) {
        return { preferredChannel: 'email', priority: 'medium' }
      }
      // Solo tiene fijo, sin WA y sin email
      return { preferredChannel: 'none', priority: 'low' }
    }

    if (!hasPhone && hasEmail) {
      return { preferredChannel: 'email', priority: 'medium' }
    }

    return { preferredChannel: 'none', priority: 'low' }
  }
}
