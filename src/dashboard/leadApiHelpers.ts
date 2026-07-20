import type { Request } from 'express'
import type { LeadFilters, LeadModule } from '../types/prospect-lead'

export function parseLeadFilters(req: Request, module: LeadModule): LeadFilters {
  const q = req.query as Record<string, string>
  return {
    module,
    temperature: q.temperature,
    hasWebsite: q.hasWebsite !== undefined ? q.hasWebsite === 'true' : undefined,
    hasInstagram: q.hasInstagram !== undefined ? q.hasInstagram === 'true' : undefined,
    hasWhatsapp: q.hasWhatsapp !== undefined ? q.hasWhatsapp === 'true' : undefined,
    contactado: q.contactado !== undefined ? q.contactado === 'true' : undefined,
    enSeguimiento: q.enSeguimiento !== undefined ? q.enSeguimiento === 'true' : undefined,
    minScore: q.minScore ? parseInt(q.minScore, 10) : undefined,
    maxScore: q.maxScore ? parseInt(q.maxScore, 10) : undefined,
    search: q.search,
    category: q.category,
    searchCategory: q.searchCategory,
  }
}
