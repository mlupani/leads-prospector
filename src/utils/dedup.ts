import crypto from 'crypto'
import type { RawLead, EnrichedLead } from '../types/lead'

/**
 * Genera una clave de deduplicación para un lead.
 * Prioriza placeId, luego nombre+dirección normalizado.
 */
export function generateDedupKey(lead: Pick<RawLead, 'placeId' | 'name' | 'address'>): string {
  if (lead.placeId) return `place:${lead.placeId}`
  const normalized = `${sanitizeString(lead.name)}|${sanitizeString(lead.address ?? '')}`
  return `hash:${crypto.createHash('md5').update(normalized).digest('hex')}`
}

/**
 * Deduplica un array de leads por placeId o nombre+dirección.
 */
export function deduplicateLeads<T extends Pick<RawLead, 'placeId' | 'name' | 'address'>>(
  leads: T[],
): T[] {
  const seen = new Set<string>()
  return leads.filter((lead) => {
    const key = generateDedupKey(lead)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Deduplica leads enriquecidos, además considera el website.
 */
export function deduplicateEnrichedLeads(leads: EnrichedLead[]): EnrichedLead[] {
  const seenKeys = new Set<string>()
  const seenWebsites = new Set<string>()

  return leads.filter((lead) => {
    // Dedup por dedupKey
    if (seenKeys.has(lead.dedupKey)) return false
    seenKeys.add(lead.dedupKey)

    // Dedup adicional por website
    if (lead.website) {
      const normalizedWeb = normalizeUrl(lead.website)
      if (seenWebsites.has(normalizedWeb)) return false
      seenWebsites.add(normalizedWeb)
    }

    return true
  })
}

/**
 * Deduplica un array de strings (emails, teléfonos, etc.)
 */
export function deduplicateArray<T>(items: T[]): T[] {
  return Array.from(new Set(items))
}

/**
 * Normaliza una URL para comparación (remueve www, trailing slash, etc.)
 */
function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.hostname.replace(/^www\./, '')}${parsed.pathname}`.replace(/\/$/, '').toLowerCase()
  } catch {
    return url.toLowerCase()
  }
}

/**
 * Sanitiza un string para comparación (lowercase, sin espacios extra, sin acentos).
 */
export function sanitizeString(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quitar acentos
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
