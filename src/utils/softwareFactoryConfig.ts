import fs from 'fs'
import path from 'path'
import type { MapsSearchInput } from '../types/mis-productos-lead'

const CONFIG_FILE = path.join(process.cwd(), 'src', 'data', 'config.json')

export interface SoftwareFactoryConfig {
  zones: string[]
  businessTypes: string[]
  maxResultsPerSearch: number
  waTemplate: string
}

export const DEFAULT_SOFTWARE_FACTORY_CONFIG: SoftwareFactoryConfig = {
  zones: ['Lanus', 'Avellaneda', 'Caballito', 'Flores', 'Microcentro', 'Lugano', 'Belgrano'],
  businessTypes: ['gimnasio', 'inmobiliaria', 'restaurante', 'hotel', 'apart hotel', 'centro de estetica', 'administrador de consorcios', 'administrador de propiedades', 'concesionaria', 'concesionario de autos', 'alquiler de autos', 'alquiler de vehiculos', 'empresa de seguridad', 'vigilancia privada', 'empresa de logistica', 'logistica y distribucion'],
  maxResultsPerSearch: 20,
  waTemplate: '',
}

export function loadSoftwareFactoryConfig(): SoftwareFactoryConfig {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
    const sf = raw?.softwarefactory
    if (sf && typeof sf === 'object') {
      return {
        zones: Array.isArray(sf.zones) && sf.zones.length > 0
          ? sf.zones.map(String)
          : DEFAULT_SOFTWARE_FACTORY_CONFIG.zones,
        businessTypes: Array.isArray(sf.businessTypes) && sf.businessTypes.length > 0
          ? sf.businessTypes.map(String)
          : DEFAULT_SOFTWARE_FACTORY_CONFIG.businessTypes,
        maxResultsPerSearch: typeof sf.maxResultsPerSearch === 'number'
          ? sf.maxResultsPerSearch
          : DEFAULT_SOFTWARE_FACTORY_CONFIG.maxResultsPerSearch,
        waTemplate: typeof sf.waTemplate === 'string' ? sf.waTemplate : '',
      }
    }
  } catch { /* fallback */ }
  return DEFAULT_SOFTWARE_FACTORY_CONFIG
}

export interface BuildSearchesOptions {
  keyword?: string
  location?: string
}

/**
 * Genera búsquedas cruzando rubros × zonas.
 * Si se pasa keyword/location, filtra a ese rubro y/o zona.
 */
export function buildSoftwareFactorySearches(
  config: SoftwareFactoryConfig,
  options: BuildSearchesOptions = {},
): MapsSearchInput[] {
  const keywords = options.keyword?.trim()
    ? [options.keyword.trim()]
    : config.businessTypes

  const zones = options.location?.trim()
    ? [options.location.trim()]
    : config.zones

  const searches: MapsSearchInput[] = []

  for (const keyword of keywords) {
    for (const zone of zones) {
      searches.push({
        query: keyword,
        city: zone,
        maxResults: config.maxResultsPerSearch,
      })
    }
  }

  return searches
}
