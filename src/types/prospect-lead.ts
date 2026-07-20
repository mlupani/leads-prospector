import { z } from 'zod'
import {
  LeadTemperatureSchema,
  OpportunityReasonSchema,
  WebsiteAnalysisSchema,
  type MisProductosLead,
} from './mis-productos-lead'
import { LeadOwnerSchema, type LeadOwner } from './lead-owner'

export const LeadModuleSchema = z.enum(['parrillas', 'misproductos', 'softwarefactory'])
export type LeadModule = z.infer<typeof LeadModuleSchema>

export const ProspectLeadSchema = z.object({
  id: z.string().uuid(),
  module: LeadModuleSchema,
  dedupKey: z.string(),
  externalId: z.string().optional(),

  businessName: z.string(),
  category: z.string().optional(),
  searchCategory: z.string().optional(),
  city: z.string().optional(),
  address: z.string().optional(),

  phone: z.string().optional(),
  phoneNormalized: z.string().optional(),
  phones: z.array(z.string()).default([]),
  email: z.string().optional(),
  emails: z.array(z.string()).default([]),

  instagramUrl: z.string().optional(),
  whatsappUrl: z.string().optional(),
  facebookUrl: z.string().optional(),
  website: z.string().optional(),
  googleMapsUrl: z.string().optional(),

  rating: z.number().optional(),
  reviewCount: z.number().optional(),
  description: z.string().optional(),
  schedule: z.string().optional(),

  hasWebsite: z.boolean().default(false),
  hasInstagram: z.boolean().default(false),
  hasWhatsapp: z.boolean().default(false),
  hasEcommerce: z.boolean().default(false),
  hasCatalog: z.boolean().default(false),
  sellsViaWhatsappLikely: z.boolean().default(false),
  brandingWeakLikely: z.boolean().default(false),

  websiteAnalysis: WebsiteAnalysisSchema.optional(),
  leadScore: z.number().min(0).max(100).default(0),
  leadTemperature: LeadTemperatureSchema.default('cold'),
  opportunityReason: z.array(OpportunityReasonSchema).default([]),

  preferredChannel: z.string().optional(),
  priority: z.string().optional(),
  waLink: z.string().optional(),

  contactado: z.boolean().default(false),
  contactedAt: z.string().datetime().optional(),
  contactChannel: z.string().optional(),
  contactNotes: z.string().optional(),

  enSeguimiento: z.boolean().default(false),
  seguimientoAt: z.string().datetime().optional(),

  owner: LeadOwnerSchema.optional(),

  sourceQuery: z.string().optional(),
  scrapedAt: z.string().datetime(),
  enrichedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
})

export type ProspectLead = z.infer<typeof ProspectLeadSchema>

export interface LeadFilters {
  module: LeadModule
  temperature?: string
  hasWebsite?: boolean
  hasInstagram?: boolean
  hasWhatsapp?: boolean
  contactado?: boolean
  enSeguimiento?: boolean
  minScore?: number
  maxScore?: number
  search?: string
  category?: string
  searchCategory?: string
}

export interface LeadStats {
  total: number
  hot: number
  warm: number
  cold: number
  withWebsite: number
  withInstagram: number
  withWhatsapp: number
  withEmail: number
  withEcommerce: number
  withoutWeb: number
  contactado: number
  noContactado: number
  enSeguimiento: number
  avgScore: number
  withWhatsApp?: number
  noContact?: number
}

export interface DailyContactKpi {
  contactedToday: number
  goal: number
  remaining: number
  progressPercent: number
  date: string
  timezone: string
  byChannel: Record<string, number>
}

/** Input para persistir un lead scrapeado/enriquecido */
export interface ScrapedLeadInput {
  id?: string
  module: LeadModule
  dedupKey?: string
  externalId?: string
  businessName: string
  category?: string
  searchCategory?: string
  city?: string
  address?: string
  phone?: string
  phoneNormalized?: string
  phones?: string[]
  email?: string
  emails?: string[]
  instagramUrl?: string
  whatsappUrl?: string
  facebookUrl?: string
  website?: string
  googleMapsUrl?: string
  rating?: number
  reviewCount?: number
  description?: string
  schedule?: string
  hasWebsite: boolean
  hasInstagram: boolean
  hasWhatsapp: boolean
  hasEcommerce: boolean
  hasCatalog: boolean
  sellsViaWhatsappLikely: boolean
  brandingWeakLikely: boolean
  websiteAnalysis?: MisProductosLead['websiteAnalysis']
  leadScore: number
  leadTemperature: MisProductosLead['leadTemperature']
  opportunityReason?: MisProductosLead['opportunityReason']
  preferredChannel?: string
  priority?: string
  waLink?: string
  contactado?: boolean
  owner?: LeadOwner
  sourceQuery?: string
  scrapedAt: string
  enrichedAt?: string
}
