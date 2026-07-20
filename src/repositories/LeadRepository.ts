import { query, queryOne } from '../db/pool'
import type {
  DailyContactKpi,
  LeadFilters,
  LeadModule,
  LeadStats,
  ProspectLead,
  ScrapedLeadInput,
} from '../types/prospect-lead'
import type { EnrichedLead } from '../types/lead'
import type { MisProductosLead } from '../types/mis-productos-lead'
import { resolveWhatsAppUrl } from '../utils/phone'
import { getLeadEmails } from '../utils/emailContacts'
import { mergeLeadOwner, type LeadOwner } from '../types/lead-owner'

function deduplicateEmails(emails: string[]): string[] {
  return [...new Set(emails.map((e) => e.toLowerCase().trim()).filter(Boolean))]
}

function deduplicatePhones(phones: string[]): string[] {
  return [...new Set(phones.map((p) => p.trim()).filter(Boolean))]
}

interface ProspectLeadRow {
  id: string
  module: LeadModule
  dedup_key: string
  external_id: string | null
  business_name: string
  category: string | null
  search_category: string | null
  city: string | null
  address: string | null
  phone: string | null
  phone_normalized: string | null
  phones: string[] | null
  email: string | null
  emails: string[] | null
  instagram_url: string | null
  whatsapp_url: string | null
  facebook_url: string | null
  website: string | null
  google_maps_url: string | null
  rating: string | null
  review_count: number | null
  description: string | null
  schedule: string | null
  has_website: boolean
  has_instagram: boolean
  has_whatsapp: boolean
  has_ecommerce: boolean
  has_catalog: boolean
  sells_via_whatsapp_likely: boolean
  branding_weak_likely: boolean
  website_analysis: unknown
  lead_score: number
  lead_temperature: 'hot' | 'warm' | 'cold'
  opportunity_reasons: string[] | null
  preferred_channel: string | null
  priority: string | null
  wa_link: string | null
  contactado: boolean
  contacted_at: Date | null
  contact_channel: string | null
  contact_notes: string | null
  en_seguimiento: boolean
  seguimiento_at: Date | null
  owner: LeadOwner | null
  source_query: string | null
  scraped_at: Date
  enriched_at: Date | null
  created_at: Date
  updated_at: Date
}

function buildDedupKey(input: ScrapedLeadInput): string {
  if (input.dedupKey) return input.dedupKey
  if (input.externalId) return input.externalId
  if (input.googleMapsUrl) return input.googleMapsUrl
  return `${input.businessName}|${input.address ?? ''}`.toLowerCase().trim()
}

function rowToProspectLead(row: ProspectLeadRow): ProspectLead {
  return {
    id: row.id,
    module: row.module,
    dedupKey: row.dedup_key,
    externalId: row.external_id ?? undefined,
    businessName: row.business_name,
    category: row.category ?? undefined,
    searchCategory: row.search_category ?? undefined,
    city: row.city ?? undefined,
    address: row.address ?? undefined,
    phone: row.phone ?? undefined,
    phoneNormalized: row.phone_normalized ?? undefined,
    phones: row.phones ?? [],
    email: row.email ?? undefined,
    emails: row.emails ?? [],
    instagramUrl: row.instagram_url ?? undefined,
    whatsappUrl: row.whatsapp_url ?? undefined,
    facebookUrl: row.facebook_url ?? undefined,
    website: row.website ?? undefined,
    googleMapsUrl: row.google_maps_url ?? undefined,
    rating: row.rating ? Number(row.rating) : undefined,
    reviewCount: row.review_count ?? undefined,
    description: row.description ?? undefined,
    schedule: row.schedule ?? undefined,
    hasWebsite: row.has_website,
    hasInstagram: row.has_instagram,
    hasWhatsapp: row.has_whatsapp,
    hasEcommerce: row.has_ecommerce,
    hasCatalog: row.has_catalog,
    sellsViaWhatsappLikely: row.sells_via_whatsapp_likely,
    brandingWeakLikely: row.branding_weak_likely,
    websiteAnalysis: (row.website_analysis as ProspectLead['websiteAnalysis']) ?? undefined,
    leadScore: row.lead_score,
    leadTemperature: row.lead_temperature,
    opportunityReason: (row.opportunity_reasons ?? []) as ProspectLead['opportunityReason'],
    preferredChannel: row.preferred_channel ?? undefined,
    priority: row.priority ?? undefined,
    waLink: row.wa_link ?? undefined,
    contactado: row.contactado,
    contactedAt: row.contacted_at?.toISOString(),
    contactChannel: row.contact_channel ?? undefined,
    contactNotes: row.contact_notes ?? undefined,
    enSeguimiento: row.en_seguimiento,
    seguimientoAt: row.seguimiento_at?.toISOString(),
    owner: (row.owner as ProspectLead['owner']) ?? undefined,
    sourceQuery: row.source_query ?? undefined,
    scrapedAt: row.scraped_at.toISOString(),
    enrichedAt: row.enriched_at?.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }
}

export function scrapedLeadToInput(
  lead: MisProductosLead,
  module: LeadModule,
  searchCategory?: string,
): ScrapedLeadInput {
  return {
    ...lead,
    module,
    searchCategory: searchCategory ?? lead.sourceQuery,
    emails: lead.emails ?? [],
    phones: lead.phones ?? (lead.phone ? [lead.phone] : []),
    email: lead.email ?? lead.emails?.[0],
    contactado: lead.contactado ?? false,
    owner: lead.owner,
  }
}

export function enrichedLeadToInput(lead: EnrichedLead): ScrapedLeadInput {
  const emails = lead.emails ?? lead.webEnrichment?.emails ?? []
  return {
    id: lead.placeId,
    businessName: lead.name,
    category: lead.category,
    searchCategory: lead.searchQuery,
    city: lead.city,
    address: lead.address,
    phone: lead.phone,
    phoneNormalized: lead.phoneNormalized,
    phones: lead.phone ? [lead.phone] : [],
    email: emails[0],
    emails,
    instagramUrl: lead.instagramUrl,
    whatsappUrl: lead.waLink,
    waLink: lead.waLink,
    website: lead.website,
    googleMapsUrl: lead.mapsUrl,
    rating: lead.rating,
    reviewCount: lead.totalReviews,
    hasWebsite: !!lead.website,
    hasInstagram: !!lead.instagramUrl,
    hasWhatsapp: lead.preferredChannel === 'whatsapp',
    hasEcommerce: false,
    hasCatalog: false,
    sellsViaWhatsappLikely: lead.isWhatsAppCandidate,
    brandingWeakLikely: false,
    leadScore: lead.priority === 'high' ? 80 : lead.priority === 'medium' ? 50 : 20,
    leadTemperature: lead.priority === 'high' ? 'hot' : lead.priority === 'medium' ? 'warm' : 'cold',
    opportunityReason: [],
    preferredChannel: lead.preferredChannel,
    priority: lead.priority,
    sourceQuery: lead.searchQuery,
    scrapedAt: lead.discoveredAt,
    enrichedAt: lead.enrichedAt,
    module: 'parrillas',
    externalId: lead.placeId,
    dedupKey: lead.placeId,
    contactado: false,
  }
}

export class LeadRepository {
  async upsertMany(leads: ScrapedLeadInput[]): Promise<{ inserted: number; updated: number }> {
    let inserted = 0
    let updated = 0

    for (const lead of leads) {
      const dedupKey = buildDedupKey(lead)
      const emails = deduplicateEmails(lead.emails ?? (lead.email ? [lead.email] : []))
      const phones = deduplicatePhones(lead.phones ?? (lead.phone ? [lead.phone] : []))
      const primaryEmail = lead.email ?? emails[0]

      const existing = await queryOne<{ id: string; owner: LeadOwner | null }>(
        `SELECT id, owner FROM prospect_leads WHERE module = $1 AND dedup_key = $2`,
        [lead.module, dedupKey],
      )

      const mergedOwner = mergeLeadOwner(
        (existing?.owner as LeadOwner | null) ?? undefined,
        lead.owner?.contacts ?? [],
      ) ?? lead.owner

      const values = [
        lead.externalId ?? lead.id ?? null,
        lead.businessName,
        lead.category ?? null,
        lead.searchCategory ?? lead.sourceQuery ?? null,
        lead.city ?? null,
        lead.address ?? null,
        lead.phone ?? null,
        lead.phoneNormalized ?? null,
        JSON.stringify(phones),
        primaryEmail ?? null,
        JSON.stringify(emails),
        lead.instagramUrl ?? null,
        lead.whatsappUrl ?? null,
        lead.facebookUrl ?? null,
        lead.website ?? null,
        lead.googleMapsUrl ?? null,
        lead.rating ?? null,
        lead.reviewCount ?? null,
        lead.description ?? null,
        lead.schedule ?? null,
        lead.hasWebsite,
        lead.hasInstagram,
        lead.hasWhatsapp,
        lead.hasEcommerce,
        lead.hasCatalog,
        lead.sellsViaWhatsappLikely,
        lead.brandingWeakLikely,
        lead.websiteAnalysis ? JSON.stringify(lead.websiteAnalysis) : null,
        lead.leadScore,
        lead.leadTemperature,
        JSON.stringify(lead.opportunityReason ?? []),
        lead.preferredChannel ?? null,
        lead.priority ?? null,
        lead.waLink ?? null,
        mergedOwner ? JSON.stringify(mergedOwner) : '{}',
        lead.sourceQuery ?? null,
        lead.scrapedAt,
        lead.enrichedAt ?? null,
      ]

      if (existing) {
        await query(
          `UPDATE prospect_leads SET
            external_id = $3,
            business_name = $4,
            category = $5,
            search_category = $6,
            city = $7,
            address = $8,
            phone = $9,
            phone_normalized = $10,
            phones = $11::jsonb,
            email = $12,
            emails = $13::jsonb,
            instagram_url = $14,
            whatsapp_url = $15,
            facebook_url = $16,
            website = $17,
            google_maps_url = $18,
            rating = $19,
            review_count = $20,
            description = $21,
            schedule = $22,
            has_website = $23,
            has_instagram = $24,
            has_whatsapp = $25,
            has_ecommerce = $26,
            has_catalog = $27,
            sells_via_whatsapp_likely = $28,
            branding_weak_likely = $29,
            website_analysis = $30::jsonb,
            lead_score = $31,
            lead_temperature = $32,
            opportunity_reasons = $33::jsonb,
            preferred_channel = $34,
            priority = $35,
            wa_link = $36,
            owner = $37::jsonb,
            source_query = $38,
            scraped_at = $39::timestamptz,
            enriched_at = $40::timestamptz
          WHERE module = $1 AND dedup_key = $2`,
          [lead.module, dedupKey, ...values],
        )
        updated++
      } else {
        await query(
          `INSERT INTO prospect_leads (
            module, dedup_key, external_id, business_name, category, search_category,
            city, address, phone, phone_normalized, phones, email, emails,
            instagram_url, whatsapp_url, facebook_url, website, google_maps_url,
            rating, review_count, description, schedule,
            has_website, has_instagram, has_whatsapp, has_ecommerce, has_catalog,
            sells_via_whatsapp_likely, branding_weak_likely, website_analysis,
            lead_score, lead_temperature, opportunity_reasons,
            preferred_channel, priority, wa_link, owner, contactado,
            source_query, scraped_at, enriched_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13::jsonb,
            $14, $15, $16, $17, $18, $19, $20, $21, $22,
            $23, $24, $25, $26, $27, $28, $29, $30::jsonb,
            $31, $32, $33::jsonb, $34, $35, $36, $37::jsonb, false,
            $38, $39::timestamptz, $40::timestamptz
          )`,
          [lead.module, dedupKey, ...values],
        )
        inserted++
      }
    }

    return { inserted, updated }
  }

  async findByModule(filters: LeadFilters): Promise<ProspectLead[]> {
    const conditions = ['module = $1']
    const params: unknown[] = [filters.module]
    let idx = 2

    if (filters.temperature) {
      conditions.push(`lead_temperature = $${idx++}`)
      params.push(filters.temperature)
    }
    if (filters.hasWebsite !== undefined) {
      conditions.push(`has_website = $${idx++}`)
      params.push(filters.hasWebsite)
    }
    if (filters.hasInstagram !== undefined) {
      conditions.push(`has_instagram = $${idx++}`)
      params.push(filters.hasInstagram)
    }
    if (filters.hasWhatsapp !== undefined) {
      conditions.push(`has_whatsapp = $${idx++}`)
      params.push(filters.hasWhatsapp)
    }
    if (filters.contactado !== undefined) {
      conditions.push(`contactado = $${idx++}`)
      params.push(filters.contactado)
    }
    if (filters.enSeguimiento !== undefined) {
      conditions.push(`en_seguimiento = $${idx++}`)
      params.push(filters.enSeguimiento)
    }
    if (filters.minScore !== undefined) {
      conditions.push(`lead_score >= $${idx++}`)
      params.push(filters.minScore)
    }
    if (filters.maxScore !== undefined) {
      conditions.push(`lead_score <= $${idx++}`)
      params.push(filters.maxScore)
    }
    if (filters.category) {
      conditions.push(`category ILIKE $${idx++}`)
      params.push(`%${filters.category}%`)
    }
    if (filters.searchCategory) {
      conditions.push(`search_category ILIKE $${idx++}`)
      params.push(`%${filters.searchCategory}%`)
    }
    if (filters.search) {
      conditions.push(`(
        business_name ILIKE $${idx} OR
        category ILIKE $${idx} OR
        search_category ILIKE $${idx} OR
        city ILIKE $${idx} OR
        address ILIKE $${idx} OR
        email ILIKE $${idx} OR
        owner->'primary'->>'name' ILIKE $${idx} OR
        owner->'primary'->>'email' ILIKE $${idx}
      )`)
      params.push(`%${filters.search}%`)
      idx++
    }

    const rows = await query<ProspectLeadRow>(
      `SELECT * FROM prospect_leads
       WHERE ${conditions.join(' AND ')}
       ORDER BY lead_score DESC, scraped_at DESC`,
      params,
    )
    return rows.map(rowToProspectLead)
  }

  async getStats(module: LeadModule): Promise<LeadStats> {
    const row = await queryOne<{
      total: string
      hot: string
      warm: string
      cold: string
      with_website: string
      with_instagram: string
      with_whatsapp: string
      with_email: string
      with_ecommerce: string
      without_web: string
      contactado: string
      no_contactado: string
      en_seguimiento: string
      avg_score: string | null
      with_wa_channel: string
      with_email_channel: string
      no_contact_channel: string
    }>(
      `SELECT
        COUNT(*)::text AS total,
        COUNT(*) FILTER (WHERE lead_temperature = 'hot')::text AS hot,
        COUNT(*) FILTER (WHERE lead_temperature = 'warm')::text AS warm,
        COUNT(*) FILTER (WHERE lead_temperature = 'cold')::text AS cold,
        COUNT(*) FILTER (WHERE has_website)::text AS with_website,
        COUNT(*) FILTER (WHERE has_instagram)::text AS with_instagram,
        COUNT(*) FILTER (WHERE has_whatsapp)::text AS with_whatsapp,
        COUNT(*) FILTER (WHERE email IS NOT NULL OR jsonb_array_length(emails) > 0)::text AS with_email,
        COUNT(*) FILTER (WHERE has_ecommerce)::text AS with_ecommerce,
        COUNT(*) FILTER (WHERE NOT has_website)::text AS without_web,
        COUNT(*) FILTER (WHERE contactado)::text AS contactado,
        COUNT(*) FILTER (WHERE NOT contactado)::text AS no_contactado,
        COUNT(*) FILTER (WHERE en_seguimiento)::text AS en_seguimiento,
        ROUND(AVG(lead_score))::text AS avg_score,
        COUNT(*) FILTER (WHERE preferred_channel = 'whatsapp')::text AS with_wa_channel,
        COUNT(*) FILTER (WHERE preferred_channel = 'email')::text AS with_email_channel,
        COUNT(*) FILTER (WHERE preferred_channel = 'none' OR preferred_channel IS NULL)::text AS no_contact_channel
      FROM prospect_leads WHERE module = $1`,
      [module],
    )

    const stats: LeadStats = {
      total: Number(row?.total ?? 0),
      hot: Number(row?.hot ?? 0),
      warm: Number(row?.warm ?? 0),
      cold: Number(row?.cold ?? 0),
      withWebsite: Number(row?.with_website ?? 0),
      withInstagram: Number(row?.with_instagram ?? 0),
      withWhatsapp: Number(row?.with_whatsapp ?? 0),
      withEmail: Number(row?.with_email ?? 0),
      withEcommerce: Number(row?.with_ecommerce ?? 0),
      withoutWeb: Number(row?.without_web ?? 0),
      contactado: Number(row?.contactado ?? 0),
      noContactado: Number(row?.no_contactado ?? 0),
      enSeguimiento: Number(row?.en_seguimiento ?? 0),
      avgScore: Number(row?.avg_score ?? 0),
    }

    if (module === 'parrillas') {
      stats.withWhatsApp = Number(row?.with_wa_channel ?? 0)
      stats.withEmail = Number(row?.with_email_channel ?? 0)
      stats.noContact = Number(row?.no_contact_channel ?? 0)
    }

    return stats
  }

  async getDailyContactKpi(
    goal: number,
    timezone = 'America/Argentina/Buenos_Aires',
  ): Promise<DailyContactKpi> {
    const row = await queryOne<{
      contacted_today: string
      date_label: string
    }>(
      `SELECT
        COUNT(*)::text AS contacted_today,
        TO_CHAR(NOW() AT TIME ZONE $1, 'YYYY-MM-DD') AS date_label
      FROM prospect_leads
      WHERE contactado = true
        AND contacted_at IS NOT NULL
        AND contacted_at >= (DATE_TRUNC('day', NOW() AT TIME ZONE $1) AT TIME ZONE $1)
        AND contacted_at < ((DATE_TRUNC('day', NOW() AT TIME ZONE $1) + INTERVAL '1 day') AT TIME ZONE $1)`,
      [timezone],
    )

    const channelRows = await query<{ channel: string | null; count: string }>(
      `SELECT COALESCE(NULLIF(contact_channel, ''), 'manual') AS channel, COUNT(*)::text AS count
      FROM prospect_leads
      WHERE contactado = true
        AND contacted_at IS NOT NULL
        AND contacted_at >= (DATE_TRUNC('day', NOW() AT TIME ZONE $1) AT TIME ZONE $1)
        AND contacted_at < ((DATE_TRUNC('day', NOW() AT TIME ZONE $1) + INTERVAL '1 day') AT TIME ZONE $1)
      GROUP BY 1`,
      [timezone],
    )

    const contactedToday = Number(row?.contacted_today ?? 0)
    const remaining = Math.max(0, goal - contactedToday)
    const progressPercent = goal > 0
      ? Math.min(100, Math.round((contactedToday / goal) * 100))
      : 0

    const byChannel: Record<string, number> = {}
    for (const channelRow of channelRows) {
      byChannel[channelRow.channel ?? 'manual'] = Number(channelRow.count ?? 0)
    }

    return {
      contactedToday,
      goal,
      remaining,
      progressPercent,
      date: row?.date_label ?? new Date().toISOString().slice(0, 10),
      timezone,
      byChannel,
    }
  }

  async findById(id: string): Promise<ProspectLead | null> {
    const row = await queryOne<ProspectLeadRow>(`SELECT * FROM prospect_leads WHERE id = $1`, [id])
    return row ? rowToProspectLead(row) : null
  }

  async findByExternalId(module: LeadModule, externalId: string): Promise<ProspectLead | null> {
    const row = await queryOne<ProspectLeadRow>(
      `SELECT * FROM prospect_leads WHERE module = $1 AND (external_id = $2 OR dedup_key = $2) LIMIT 1`,
      [module, externalId],
    )
    return row ? rowToProspectLead(row) : null
  }

  async deleteById(id: string): Promise<boolean> {
    const rows = await query(`DELETE FROM prospect_leads WHERE id = $1 RETURNING id`, [id])
    return rows.length > 0
  }

  async markContacted(
    id: string,
    options: { contactChannel?: string; contactNotes?: string } = {},
  ): Promise<ProspectLead | null> {
    const row = await queryOne<ProspectLeadRow>(
      `UPDATE prospect_leads SET
        contactado = true,
        contacted_at = NOW(),
        contact_channel = COALESCE($2, contact_channel),
        contact_notes = COALESCE($3, contact_notes)
      WHERE id = $1
      RETURNING *`,
      [id, options.contactChannel ?? null, options.contactNotes ?? null],
    )
    return row ? rowToProspectLead(row) : null
  }

  async setContactado(id: string, contactado: boolean): Promise<ProspectLead | null> {
    const row = await queryOne<ProspectLeadRow>(
      `UPDATE prospect_leads SET
        contactado = $2,
        contacted_at = CASE WHEN $2 THEN NOW() ELSE NULL END
      WHERE id = $1
      RETURNING *`,
      [id, contactado],
    )
    return row ? rowToProspectLead(row) : null
  }

  async setEnSeguimiento(id: string, enSeguimiento: boolean): Promise<ProspectLead | null> {
    const row = await queryOne<ProspectLeadRow>(
      `UPDATE prospect_leads SET
        en_seguimiento = $2,
        seguimiento_at = CASE WHEN $2 THEN NOW() ELSE NULL END
      WHERE id = $1
      RETURNING *`,
      [id, enSeguimiento],
    )
    return row ? rowToProspectLead(row) : null
  }

  async updateLeadFields(
    id: string,
    updates: {
      leadScore?: number
      leadTemperature?: ProspectLead['leadTemperature']
      opportunityReason?: ProspectLead['opportunityReason']
      contactado?: boolean
      enSeguimiento?: boolean
    },
  ): Promise<ProspectLead | null> {
    const row = await queryOne<ProspectLeadRow>(
      `UPDATE prospect_leads SET
        lead_score = COALESCE($2, lead_score),
        lead_temperature = COALESCE($3, lead_temperature),
        opportunity_reasons = COALESCE($4::jsonb, opportunity_reasons),
        contactado = COALESCE($5, contactado),
        contacted_at = CASE
          WHEN $5 = true THEN COALESCE(contacted_at, NOW())
          WHEN $5 = false THEN NULL
          ELSE contacted_at
        END,
        en_seguimiento = COALESCE($6, en_seguimiento),
        seguimiento_at = CASE
          WHEN $6 = true THEN COALESCE(seguimiento_at, NOW())
          WHEN $6 = false THEN NULL
          ELSE seguimiento_at
        END
      WHERE id = $1
      RETURNING *`,
      [
        id,
        updates.leadScore ?? null,
        updates.leadTemperature ?? null,
        updates.opportunityReason ? JSON.stringify(updates.opportunityReason) : null,
        updates.contactado ?? null,
        updates.enSeguimiento ?? null,
      ],
    )
    return row ? rowToProspectLead(row) : null
  }
}

export const leadRepository = new LeadRepository()

/** Convierte ProspectLead al formato que espera el dashboard de maps/scrapers */
export function prospectLeadToDashboardLead(lead: ProspectLead): MisProductosLead & {
  contactado: boolean
  email?: string
  emails: string[]
  hasEmail: boolean
  searchCategory?: string
  name?: string
  placeId?: string
  preferredChannel?: string
  waLink?: string
  waPreparedMessage?: string
} {
  const whatsappUrl = resolveWhatsAppUrl(lead.whatsappUrl, lead.phone, lead.phones)
  const waLink = resolveWhatsAppUrl(lead.waLink ?? lead.whatsappUrl, lead.phone, lead.phones)
  const emails = getLeadEmails(lead)

  return {
    id: lead.id,
    businessName: lead.businessName,
    name: lead.businessName,
    placeId: lead.externalId ?? lead.id,
    category: lead.category,
    searchCategory: lead.searchCategory,
    city: lead.city,
    address: lead.address,
    phone: lead.phone,
    email: emails[0] ?? lead.email,
    emails,
    hasEmail: emails.length > 0,
    phones: lead.phones,
    website: lead.website,
    googleMapsUrl: lead.googleMapsUrl,
    instagramUrl: lead.instagramUrl,
    whatsappUrl,
    facebookUrl: lead.facebookUrl,
    rating: lead.rating,
    reviewCount: lead.reviewCount,
    description: lead.description,
    schedule: lead.schedule,
    hasWebsite: lead.hasWebsite,
    hasInstagram: lead.hasInstagram,
    hasWhatsapp: lead.hasWhatsapp || !!whatsappUrl,
    hasEcommerce: lead.hasEcommerce,
    hasCatalog: lead.hasCatalog,
    sellsViaWhatsappLikely: lead.sellsViaWhatsappLikely,
    brandingWeakLikely: lead.brandingWeakLikely,
    websiteAnalysis: lead.websiteAnalysis,
    leadScore: lead.leadScore,
    leadTemperature: lead.leadTemperature,
    opportunityReason: lead.opportunityReason,
    preferredChannel: lead.preferredChannel,
    waLink,
    contactado: lead.contactado,
    contactedAt: lead.contactedAt,
    contactChannel: lead.contactChannel,
    enSeguimiento: lead.enSeguimiento,
    seguimientoAt: lead.seguimientoAt,
    owner: lead.owner,
    sourceQuery: lead.sourceQuery ?? '',
    scrapedAt: lead.scrapedAt,
    enrichedAt: lead.enrichedAt,
  }
}

export function prospectLeadToParrillasLead(lead: ProspectLead) {
  const waLink = resolveWhatsAppUrl(lead.waLink ?? lead.whatsappUrl, lead.phone, lead.phones)

  return {
    placeId: lead.externalId ?? lead.id,
    id: lead.id,
    name: lead.businessName,
    address: lead.address,
    neighborhood: undefined,
    city: lead.city,
    category: lead.category ?? lead.searchCategory,
    phone: lead.phone,
    website: lead.website,
    rating: lead.rating,
    totalReviews: lead.reviewCount,
    mapsUrl: lead.googleMapsUrl,
    searchQuery: lead.sourceQuery ?? lead.searchCategory ?? '',
    discoveredAt: lead.scrapedAt,
    phoneNormalized: lead.phoneNormalized,
    isWhatsAppCandidate: lead.hasWhatsapp || !!waLink,
    waLink,
    emails: lead.emails,
    email: lead.email,
    instagramUrl: lead.instagramUrl,
    preferredChannel: lead.preferredChannel ?? (lead.hasWhatsapp ? 'whatsapp' : lead.email ? 'email' : 'none'),
    priority: lead.priority ?? 'low',
    dedupKey: lead.dedupKey,
    enrichedAt: lead.enrichedAt,
    contactado: lead.contactado,
    contactedAt: lead.contactedAt,
    enSeguimiento: lead.enSeguimiento,
    seguimientoAt: lead.seguimientoAt,
  }
}
