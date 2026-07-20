import type { MisProductosLead } from '../types/mis-productos-lead'
import type { WebsiteAnalysis } from '../types/mis-productos-lead'
import type { WebEnrichment } from '../types/lead'
import { mergeLeadOwner } from '../types/lead-owner'
import { filterValidEmails } from './emailContacts'
import { resolveWhatsAppUrl } from './phone'

export function mergeLeadContacts(
  lead: MisProductosLead,
  websiteAnalysis?: WebsiteAnalysis,
): MisProductosLead {
  const ownerEmails = (websiteAnalysis?.owners ?? [])
    .map((c) => c.email)
    .filter(Boolean) as string[]

  const emails = filterValidEmails([
    ...(lead.emails ?? []),
    ...(lead.email ? [lead.email] : []),
    ...(websiteAnalysis?.emails ?? []),
    ...ownerEmails,
  ])

  const ownerPhones = (websiteAnalysis?.owners ?? [])
    .map((c) => c.phone)
    .filter(Boolean) as string[]

  const phones = dedupe([
    ...(lead.phones ?? []),
    ...(lead.phone ? [lead.phone] : []),
    ...(websiteAnalysis?.phones ?? []),
    ...ownerPhones,
  ])

  const owner = mergeLeadOwner(lead.owner, websiteAnalysis?.owners ?? [])
  const whatsappUrl = resolveWhatsAppUrl(lead.whatsappUrl, lead.phone, phones)

  return {
    ...lead,
    emails,
    email: emails[0] ?? lead.email,
    phones,
    phone: lead.phone ?? phones[0],
    whatsappUrl,
    hasWhatsapp: lead.hasWhatsapp || !!whatsappUrl,
    owner,
    hasInstagram: lead.hasInstagram || !!lead.instagramUrl || !!websiteAnalysis?.hasInstagramLink,
  }
}

export function mergeWebEnrichmentIntoLead(
  lead: MisProductosLead,
  enrichment: Partial<WebEnrichment>,
): MisProductosLead {
  const emails = filterValidEmails([
    ...(lead.emails ?? []),
    ...(lead.email ? [lead.email] : []),
    ...(enrichment.emails ?? []),
  ])

  const phones = dedupe([
    ...(lead.phones ?? []),
    ...(lead.phone ? [lead.phone] : []),
    ...(enrichment.phones ?? []),
  ])

  const whatsappFromEnrichment = enrichment.whatsappLinks?.[0]
  const whatsappUrl = resolveWhatsAppUrl(
    whatsappFromEnrichment ?? lead.whatsappUrl,
    lead.phone,
    phones,
  )

  return {
    ...lead,
    emails,
    email: emails[0] ?? lead.email,
    phones,
    phone: lead.phone ?? phones[0],
    whatsappUrl,
    hasWhatsapp: lead.hasWhatsapp || !!whatsappUrl,
  }
}

function dedupe(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))]
}
