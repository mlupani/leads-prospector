import { z } from 'zod'

// ── Canal preferido de contacto ───────────────────────────────────────────────
export const PreferredChannelSchema = z.enum(['whatsapp', 'email', 'none'])
export type PreferredChannel = z.infer<typeof PreferredChannelSchema>

// ── Prioridad del lead ────────────────────────────────────────────────────────
export const LeadPrioritySchema = z.enum(['high', 'medium', 'low'])
export type LeadPriority = z.infer<typeof LeadPrioritySchema>

// ── Estado del outreach ───────────────────────────────────────────────────────
export const OutreachStatusSchema = z.enum([
  'pending',
  'sent',
  'failed',
  'skipped',
  'no_contact',
])
export type OutreachStatus = z.infer<typeof OutreachStatusSchema>

// ── Lead crudo (raw) - datos directos de Google Places ───────────────────────
export const RawLeadSchema = z.object({
  placeId: z.string(),
  name: z.string(),
  address: z.string().optional(),
  neighborhood: z.string().optional(),
  city: z.string().optional(),
  category: z.string().optional(),
  phone: z.string().optional(),
  website: z.string().url().optional(),
  rating: z.number().optional(),
  totalReviews: z.number().optional(),
  mapsUrl: z.string().url().optional(),
  searchQuery: z.string(),
  discoveredAt: z.string().datetime(),
})

export type RawLead = z.infer<typeof RawLeadSchema>

// ── Datos de enriquecimiento web ──────────────────────────────────────────────
export const WebEnrichmentSchema = z.object({
  emails: z.array(z.string()).default([]),
  phones: z.array(z.string()).default([]),
  whatsappLinks: z.array(z.string()).default([]),
  instagramUrl: z.string().url().optional(),
  facebookUrl: z.string().url().optional(),
  contactPageUrl: z.string().url().optional(),
  enrichedAt: z.string().datetime().optional(),
  enrichmentSource: z.enum(['website', 'instagram', 'none']).default('none'),
  enrichmentError: z.string().optional(),
})

export type WebEnrichment = z.infer<typeof WebEnrichmentSchema>

// ── Lead enriquecido ──────────────────────────────────────────────────────────
export const EnrichedLeadSchema = RawLeadSchema.extend({
  // Teléfono normalizado E.164
  phoneNormalized: z.string().optional(),
  isWhatsAppCandidate: z.boolean().default(false),
  waLink: z.string().url().optional(),

  // Emails consolidados (Google + web scraping)
  emails: z.array(z.string()).default([]),

  // Instagram
  instagramUrl: z.string().optional(),

  // Enriquecimiento desde web
  webEnrichment: WebEnrichmentSchema.optional(),

  // Scoring
  preferredChannel: PreferredChannelSchema.default('none'),
  priority: LeadPrioritySchema.default('low'),

  // Dedup hash (nombre+dirección o placeId)
  dedupKey: z.string(),

  enrichedAt: z.string().datetime().optional(),
})

export type EnrichedLead = z.infer<typeof EnrichedLeadSchema>

// ── Resultado del outreach ────────────────────────────────────────────────────
export const OutreachResultSchema = z.object({
  placeId: z.string(),
  leadName: z.string(),
  channel: PreferredChannelSchema,
  status: OutreachStatusSchema,
  sentTo: z.string().optional(),
  waLink: z.string().optional(),
  waPreparedMessage: z.string().optional(),
  errorMessage: z.string().optional(),
  attemptedAt: z.string().datetime(),
})

export type OutreachResult = z.infer<typeof OutreachResultSchema>

// ── Parámetros de búsqueda ────────────────────────────────────────────────────
export interface SearchParams {
  keyword: string
  location: string
  maxResults?: number
}

export interface SearchBatch {
  searches: SearchParams[]
}
