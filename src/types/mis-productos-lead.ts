import { z } from 'zod'
import { LeadOwnerSchema } from './lead-owner'

// ── Temperatura del lead ──────────────────────────────────────────────────────
export const LeadTemperatureSchema = z.enum(['hot', 'warm', 'cold'])
export type LeadTemperature = z.infer<typeof LeadTemperatureSchema>

// ── Razones de oportunidad ────────────────────────────────────────────────────
export const OpportunityReasonSchema = z.enum([
  'no_tiene_web',
  'web_muy_basica',
  'no_tiene_ecommerce',
  'no_tiene_catalogo',
  'vende_por_whatsapp',
  'solo_instagram',
  'instagram_sin_web',
  'branding_debil',
  'muchas_resenas_mala_presencia',
  'rubro_ideal',
  'sitio_desactualizado',
  'whatsapp_como_canal_principal',
  'sin_carrito',
  'telefono_sin_web',
  'web_sin_catalogo_visible',
])
export type OpportunityReason = z.infer<typeof OpportunityReasonSchema>

// ── Análisis del sitio web ────────────────────────────────────────────────────
export const WebsiteAnalysisSchema = z.object({
  hasEcommerce: z.boolean().default(false),
  hasCatalog: z.boolean().default(false),
  hasCart: z.boolean().default(false),
  hasWhatsAppButton: z.boolean().default(false),
  hasInstagramLink: z.boolean().default(false),
  hasMenu: z.boolean().default(false),
  hasGallery: z.boolean().default(false),
  isLandingOnly: z.boolean().default(false),
  seemsOutdated: z.boolean().default(false),
  hasWeakBranding: z.boolean().default(false),
  detectedTechnologies: z.array(z.string()).default([]),
  sellsViaWhatsappLikely: z.boolean().default(false),
  emails: z.array(z.string()).default([]),
  phones: z.array(z.string()).default([]),
  analysisError: z.string().optional(),
  owners: z.array(z.object({
    name: z.string().optional(),
    role: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    linkedinUrl: z.string().optional(),
    source: z.string().optional(),
  })).default([]),
})
export type WebsiteAnalysis = z.infer<typeof WebsiteAnalysisSchema>

// ── Lead principal para "Mis Productos" ──────────────────────────────────────
export const MisProductosLeadSchema = z.object({
  // Identificación
  id: z.string(),
  businessName: z.string(),
  category: z.string().optional(),
  city: z.string().optional(),
  address: z.string().optional(),

  // Contacto
  phone: z.string().optional(),
  phoneNormalized: z.string().optional(),
  phones: z.array(z.string()).default([]),
  email: z.string().optional(),
  emails: z.array(z.string()).default([]),
  website: z.string().optional(),
  googleMapsUrl: z.string().optional(),

  // Social
  instagramUrl: z.string().optional(),
  whatsappUrl: z.string().optional(),
  facebookUrl: z.string().optional(),

  // Métricas de Google Maps
  rating: z.number().optional(),
  reviewCount: z.number().optional(),
  description: z.string().optional(),
  schedule: z.string().optional(),

  // Flags de presencia digital
  hasWebsite: z.boolean().default(false),
  hasInstagram: z.boolean().default(false),
  hasWhatsapp: z.boolean().default(false),
  hasEcommerce: z.boolean().default(false),
  hasCatalog: z.boolean().default(false),
  sellsViaWhatsappLikely: z.boolean().default(false),
  brandingWeakLikely: z.boolean().default(false),

  // Análisis del sitio web
  websiteAnalysis: WebsiteAnalysisSchema.optional(),

  // Scoring de oportunidad
  leadScore: z.number().min(0).max(100).default(0),
  leadTemperature: LeadTemperatureSchema.default('cold'),
  opportunityReason: z.array(OpportunityReasonSchema).default([]),

  // Metadata
  searchCategory: z.string().optional(),
  sourceQuery: z.string(),
  scrapedAt: z.string().datetime(),
  enrichedAt: z.string().datetime().optional(),
  contactado: z.boolean().default(false),
  contactedAt: z.string().datetime().optional(),
  contactChannel: z.string().optional(),
  enSeguimiento: z.boolean().default(false),
  seguimientoAt: z.string().datetime().optional(),
  owner: LeadOwnerSchema.optional(),
})

export type MisProductosLead = z.infer<typeof MisProductosLeadSchema>

// ── Input para búsquedas ──────────────────────────────────────────────────────
export interface MapsSearchInput {
  query: string
  maxResults?: number
  city?: string
  positiveKeywords?: string[]
  negativeKeywords?: string[]
}

export interface MapsBatchInput {
  searches: MapsSearchInput[]
  maxResultsPerSearch?: number
}

// ── Nichos ideales para "Mis Productos" ──────────────────────────────────────
export const PRIORITY_NICHES = [
  'tienda de ropa',
  'accesorios',
  'cosmética',
  'belleza',
  'repostería',
  'panadería artesanal',
  'regalos',
  'decoración',
  'emprendedores',
  'productos personalizados',
  'calzado',
  'marroquinería',
  'perfumería',
  'dietética',
  'bazar',
  'artesanías',
  'moda',
  'indumentaria',
  'joyería',
  'bisutería',
  'velas',
  'jabones artesanales',
  'tejidos',
  'cerámica',
  'ropa interior',
  'lencería',
  'librería',
  'papelería',
  'juguetería',
  'souvenirs',
  'mates',
  'infusiones',
  'suplementos naturales',
  'cosmética natural',
  'ropa de bebé',
  'muebles artesanales',
  'productos de limpieza ecológicos',
] as const

export type PriorityNiche = (typeof PRIORITY_NICHES)[number]
