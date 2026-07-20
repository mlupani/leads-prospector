import type { MapsSearchInput } from '../types/mis-productos-lead'
import type { ScrapeCoverageKey } from '../types/scrape-coverage'

export function normalizeCoverageValue(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function coverageKeyToString(key: ScrapeCoverageKey): string {
  return `${normalizeCoverageValue(key.locality)}|${normalizeCoverageValue(key.rubro)}`
}

/** Extrae localidad y rubro de una búsqueda de Maps. */
export function mapsSearchToCoverage(search: MapsSearchInput): ScrapeCoverageKey {
  return {
    locality: normalizeCoverageValue(search.city ?? ''),
    rubro: normalizeCoverageValue(search.query),
  }
}

export function formatCoverageLabel(key: ScrapeCoverageKey): string {
  const locality = key.locality || '(sin localidad)'
  return `${locality} · ${key.rubro}`
}
