import { logger } from '../config/logger'
import { GooglePlacesService } from '../services/GooglePlacesService'
import { leadRepository } from '../repositories/LeadRepository'
import { appendToJsonFile } from '../utils/persistence'
import { deduplicateLeads } from '../utils/dedup'
import type { RawLead, SearchParams } from '../types/lead'
import type { ScrapedLeadInput } from '../types/prospect-lead'

export interface DiscoverWorkflowInput {
  searches: SearchParams[]
}

export interface DiscoverWorkflowResult {
  discovered: number
  added: number
  total: number
}

function rawLeadToDbInput(raw: RawLead): ScrapedLeadInput {
  return {
    id: raw.placeId,
    module: 'parrillas',
    externalId: raw.placeId,
    dedupKey: raw.placeId,
    businessName: raw.name,
    category: raw.category,
    searchCategory: raw.searchQuery,
    city: raw.city,
    address: raw.address,
    phone: raw.phone,
    phones: raw.phone ? [raw.phone] : [],
    emails: [],
    website: raw.website,
    googleMapsUrl: raw.mapsUrl,
    rating: raw.rating,
    reviewCount: raw.totalReviews,
    hasWebsite: !!raw.website,
    hasInstagram: false,
    hasWhatsapp: false,
    hasEcommerce: false,
    hasCatalog: false,
    sellsViaWhatsappLikely: false,
    brandingWeakLikely: false,
    leadScore: 0,
    leadTemperature: 'cold',
    opportunityReason: [],
    sourceQuery: raw.searchQuery,
    scrapedAt: raw.discoveredAt,
    contactado: false,
  }
}

/**
 * Workflow de descubrimiento de leads.
 * Busca negocios en Google Places y persiste en PostgreSQL + raw-leads.json.
 */
export async function runDiscoverWorkflow(
  input: DiscoverWorkflowInput,
): Promise<DiscoverWorkflowResult> {
  logger.info({ searches: input.searches.length }, '▶ Iniciando workflow de descubrimiento')

  const placesService = new GooglePlacesService()
  const rawLeads = await placesService.searchBatch(input.searches)
  const deduped = deduplicateLeads(rawLeads)

  logger.info({ found: deduped.length }, `Negocios encontrados: ${deduped.length}`)

  const { added, total } = await appendToJsonFile<RawLead>(
    'raw-leads.json',
    deduped,
    'placeId',
  )

  if (deduped.length > 0) {
    await leadRepository.upsertMany(deduped.map(rawLeadToDbInput))
  }

  logger.info({ added, total }, '✅ Descubrimiento completado. Leads guardados en PostgreSQL y raw-leads.json')

  return { discovered: deduped.length, added, total }
}
