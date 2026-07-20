import axios, { AxiosInstance } from 'axios'
import { env } from '../config/env'
import { logger } from '../config/logger'
import { withRetry, rateLimit } from '../utils/retry'
import { deduplicateLeads, generateDedupKey } from '../utils/dedup'
import type { RawLead, SearchParams } from '../types/lead'
import type { GooglePlace, PlacesSearchResult, LegacyPlaceResult } from '../types/google-places'

const PLACES_NEW_API = 'https://places.googleapis.com/v1/places:searchText'
const PLACES_LEGACY_SEARCH = 'https://maps.googleapis.com/maps/api/place/textsearch/json'
const PLACES_LEGACY_DETAILS = 'https://maps.googleapis.com/maps/api/place/details/json'

export class GooglePlacesService {
  private readonly http: AxiosInstance

  constructor() {
    this.http = axios.create({ timeout: 15_000 })
  }

  /**
   * Busca negocios por keyword + ubicación.
   * Usa la API New Places si hay API key, de lo contrario lanza error.
   */
  async searchBusinesses(params: SearchParams): Promise<RawLead[]> {
    if (!env.GOOGLE_PLACES_API_KEY) {
      logger.warn('No hay GOOGLE_PLACES_API_KEY configurada. Saltando búsqueda de Places.')
      return []
    }

    const query = `${params.keyword} en ${params.location}`
    logger.info({ query }, 'Buscando negocios en Google Places')

    try {
      // Intentar con la API New primero
      const leads = await withRetry(() => this.searchWithNewApi(query, params))
      logger.info({ query, found: leads.length }, 'Búsqueda completada')
      return leads
    } catch (error) {
      logger.warn({ error }, 'API New falló, intentando API Legacy')
      // Fallback a la API legacy
      return withRetry(() => this.searchWithLegacyApi(query, params))
    }
  }

  /**
   * Ejecuta múltiples búsquedas en batch, respetando rate limits.
   */
  async searchBatch(searches: SearchParams[]): Promise<RawLead[]> {
    const allLeads: RawLead[] = []

    for (const search of searches) {
      const leads = await this.searchBusinesses(search)
      allLeads.push(...leads)
      await rateLimit()
    }

    const deduped = deduplicateLeads(allLeads)
    logger.info(
      { total: allLeads.length, afterDedup: deduped.length },
      'Leads crudos consolidados',
    )
    return deduped
  }

  // ── Google Places API (New) ─────────────────────────────────────────────────

  private async searchWithNewApi(query: string, params: SearchParams): Promise<RawLead[]> {
    const response = await this.http.post<PlacesSearchResult>(
      PLACES_NEW_API,
      {
        textQuery: query,
        maxResultCount: params.maxResults ?? env.PLACES_MAX_RESULTS,
        languageCode: 'es',
        regionCode: 'AR',
      },
      {
        headers: {
          'X-Goog-Api-Key': env.GOOGLE_PLACES_API_KEY!,
          'X-Goog-FieldMask': [
            'places.id',
            'places.displayName',
            'places.formattedAddress',
            'places.addressComponents',
            'places.nationalPhoneNumber',
            'places.internationalPhoneNumber',
            'places.websiteUri',
            'places.rating',
            'places.userRatingCount',
            'places.googleMapsUri',
            'places.primaryType',
            'places.primaryTypeDisplayName',
          ].join(','),
        },
      },
    )

    return (response.data.places ?? []).map((place) =>
      this.mapNewApiPlaceToLead(place, params),
    )
  }

  private mapNewApiPlaceToLead(place: GooglePlace, params: SearchParams): RawLead {
    const neighborhood = place.addressComponents?.find((c) =>
      c.types?.includes('sublocality'),
    )?.longText

    const city =
      place.addressComponents?.find((c) => c.types?.includes('locality'))?.longText ??
      place.addressComponents?.find((c) =>
        c.types?.includes('administrative_area_level_2'),
      )?.longText

    const phone =
      place.internationalPhoneNumber ?? place.nationalPhoneNumber

    return {
      placeId: place.id,
      name: place.displayName?.text ?? 'Sin nombre',
      address: place.formattedAddress,
      neighborhood,
      city,
      category:
        place.primaryTypeDisplayName?.text ??
        place.primaryType ??
        place.types?.[0],
      phone,
      website: place.websiteUri,
      rating: place.rating,
      totalReviews: place.userRatingCount,
      mapsUrl: place.googleMapsUri,
      searchQuery: `${params.keyword} en ${params.location}`,
      discoveredAt: new Date().toISOString(),
    }
  }

  // ── Google Places API (Legacy) ─────────────────────────────────────────────

  private async searchWithLegacyApi(query: string, params: SearchParams): Promise<RawLead[]> {
    const searchResponse = await this.http.get(PLACES_LEGACY_SEARCH, {
      params: {
        query,
        key: env.GOOGLE_PLACES_API_KEY,
        language: 'es',
        region: 'ar',
      },
    })

    const results: LegacyPlaceResult[] = searchResponse.data.results ?? []
    const maxResults = params.maxResults ?? env.PLACES_MAX_RESULTS
    const limited = results.slice(0, maxResults)

    const leads: RawLead[] = []

    for (const result of limited) {
      await rateLimit(500) // delay menor para detalles
      try {
        const detail = await withRetry(() => this.getLegacyPlaceDetails(result.place_id))
        leads.push(this.mapLegacyApiPlaceToLead(detail, params))
      } catch (error) {
        logger.warn({ placeId: result.place_id, error }, 'Error obteniendo detalles del lugar')
        // Usar datos básicos del search si falla el detail
        leads.push(this.mapLegacyApiPlaceToLead(result, params))
      }
    }

    return leads
  }

  private async getLegacyPlaceDetails(placeId: string): Promise<LegacyPlaceResult> {
    const response = await this.http.get(PLACES_LEGACY_DETAILS, {
      params: {
        place_id: placeId,
        key: env.GOOGLE_PLACES_API_KEY,
        language: 'es',
        fields: [
          'place_id',
          'name',
          'formatted_address',
          'formatted_phone_number',
          'international_phone_number',
          'website',
          'rating',
          'user_ratings_total',
          'url',
          'types',
          'address_components',
        ].join(','),
      },
    })
    return response.data.result as LegacyPlaceResult
  }

  private mapLegacyApiPlaceToLead(place: LegacyPlaceResult, params: SearchParams): RawLead {
    const neighborhood = place.address_components?.find((c) =>
      c.types?.includes('sublocality'),
    )?.long_name

    const city =
      place.address_components?.find((c) => c.types?.includes('locality'))?.long_name ??
      place.address_components?.find((c) =>
        c.types?.includes('administrative_area_level_2'),
      )?.long_name

    const lead: RawLead = {
      placeId: place.place_id,
      name: place.name,
      address: place.formatted_address,
      neighborhood,
      city,
      category: place.types?.[0],
      phone: place.international_phone_number ?? place.formatted_phone_number,
      website: place.website,
      rating: place.rating,
      totalReviews: place.user_ratings_total,
      mapsUrl: place.url,
      searchQuery: `${params.keyword} en ${params.location}`,
      discoveredAt: new Date().toISOString(),
    }

    // Calcular dedupKey para compatibilidad (usado luego en enrichment)
    const _key = generateDedupKey(lead)
    void _key // se usa en el enrichment workflow

    return lead
  }
}
