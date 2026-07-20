// ── Tipos para Google Places API (New) ───────────────────────────────────────

export interface PlacesSearchRequest {
  textQuery: string
  maxResultCount?: number
  languageCode?: string
  regionCode?: string
}

export interface PlacesSearchResult {
  places: GooglePlace[]
}

export interface GooglePlace {
  id: string
  displayName?: { text: string; languageCode: string }
  formattedAddress?: string
  addressComponents?: AddressComponent[]
  nationalPhoneNumber?: string
  internationalPhoneNumber?: string
  websiteUri?: string
  rating?: number
  userRatingCount?: number
  googleMapsUri?: string
  primaryType?: string
  primaryTypeDisplayName?: { text: string; languageCode: string }
  types?: string[]
}

export interface AddressComponent {
  longText: string
  shortText: string
  types?: string[]
  languageCode: string
}

// ── Legacy Places API (usado como fallback) ───────────────────────────────────
export interface LegacyPlaceResult {
  place_id: string
  name: string
  formatted_address: string
  formatted_phone_number?: string
  international_phone_number?: string
  website?: string
  rating?: number
  user_ratings_total?: number
  url?: string
  types?: string[]
  address_components?: LegacyAddressComponent[]
}

export interface LegacyAddressComponent {
  long_name: string
  short_name: string
  types?: string[]
}
