import { logger } from '../config/logger'
import { testConnection } from '../db/pool'
import {
  scrapeCoverageRepository,
  type ScrapeCoverageRepository,
} from '../repositories/ScrapeCoverageRepository'
import type { LeadModule } from '../types/prospect-lead'
import type { ScrapeCoverage } from '../types/scrape-coverage'
import type { MapsSearchInput } from '../types/mis-productos-lead'
import {
  coverageKeyToString,
  formatCoverageLabel,
  mapsSearchToCoverage,
} from '../utils/scrapeCoverage'

export interface FilterPendingResult {
  pending: MapsSearchInput[]
  skipped: MapsSearchInput[]
}

export class ScrapeCoverageService {
  constructor(private readonly repository: ScrapeCoverageRepository = scrapeCoverageRepository) {}

  async filterPendingSearches(
    module: LeadModule,
    searches: MapsSearchInput[],
    forceRescrape = false,
  ): Promise<FilterPendingResult> {
    if (forceRescrape || searches.length === 0) {
      return { pending: searches, skipped: [] }
    }

    const connected = await testConnection()
    if (!connected) {
      logger.warn('PostgreSQL no disponible — se ejecutarán todas las búsquedas sin filtrar cobertura')
      return { pending: searches, skipped: [] }
    }

    const completed = await this.repository.getCompletedKeys(module)
    const pending: MapsSearchInput[] = []
    const skipped: MapsSearchInput[] = []

    for (const search of searches) {
      const key = mapsSearchToCoverage(search)
      if (completed.has(coverageKeyToString(key))) {
        skipped.push(search)
      } else {
        pending.push(search)
      }
    }

    if (skipped.length > 0) {
      logger.info(
        {
          skipped: skipped.length,
          pending: pending.length,
          skippedSamples: skipped.slice(0, 5).map((s) => formatCoverageLabel(mapsSearchToCoverage(s))),
        },
        `Omitiendo ${skipped.length} búsqueda(s) ya scrapeadas (localidad × rubro)`,
      )
    }

    return { pending, skipped }
  }

  async markSearchCompleted(
    module: LeadModule,
    search: MapsSearchInput,
    leadsCount: number,
  ): Promise<void> {
    const connected = await testConnection()
    if (!connected) return

    const key = mapsSearchToCoverage(search)
    await this.repository.markCompleted(module, key, leadsCount)
    logger.info(
      { module, ...key, leadsCount },
      `Cobertura registrada: ${formatCoverageLabel(key)}`,
    )
  }

  async listByModule(module: LeadModule): Promise<ScrapeCoverage[]> {
    const connected = await testConnection()
    if (!connected) return []
    return this.repository.listByModule(module)
  }

  async clearEntry(module: LeadModule, locality: string, rubro: string): Promise<boolean> {
    return this.repository.deleteEntry(module, { locality, rubro })
  }
}

export const scrapeCoverageService = new ScrapeCoverageService()
