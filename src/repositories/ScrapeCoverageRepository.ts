import { query } from '../db/pool'
import type { LeadModule } from '../types/prospect-lead'
import type { ScrapeCoverage, ScrapeCoverageKey } from '../types/scrape-coverage'
import { normalizeCoverageValue } from '../utils/scrapeCoverage'

interface ScrapeCoverageRow {
  id: string
  module: LeadModule
  locality: string
  rubro: string
  leads_count: number
  scraped_at: Date
}

function rowToCoverage(row: ScrapeCoverageRow): ScrapeCoverage {
  return {
    id: row.id,
    module: row.module,
    locality: row.locality,
    rubro: row.rubro,
    leadsCount: row.leads_count,
    scrapedAt: row.scraped_at.toISOString(),
  }
}

function normalizeKey(key: ScrapeCoverageKey): ScrapeCoverageKey {
  return {
    locality: normalizeCoverageValue(key.locality),
    rubro: normalizeCoverageValue(key.rubro),
  }
}

export class ScrapeCoverageRepository {
  async getCompletedKeys(module: LeadModule): Promise<Set<string>> {
    const rows = await query<{ locality: string; rubro: string }>(
      `SELECT locality, rubro FROM scrape_coverage WHERE module = $1`,
      [module],
    )
    return new Set(rows.map((r) => `${r.locality}|${r.rubro}`))
  }

  async listByModule(module: LeadModule): Promise<ScrapeCoverage[]> {
    const rows = await query<ScrapeCoverageRow>(
      `SELECT id, module, locality, rubro, leads_count, scraped_at
       FROM scrape_coverage
       WHERE module = $1
       ORDER BY scraped_at DESC, locality ASC, rubro ASC`,
      [module],
    )
    return rows.map(rowToCoverage)
  }

  async markCompleted(
    module: LeadModule,
    key: ScrapeCoverageKey,
    leadsCount: number,
  ): Promise<void> {
    const normalized = normalizeKey(key)
    await query(
      `INSERT INTO scrape_coverage (module, locality, rubro, leads_count, scraped_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (module, locality, rubro)
       DO UPDATE SET
         leads_count = EXCLUDED.leads_count,
         scraped_at = NOW()`,
      [module, normalized.locality, normalized.rubro, leadsCount],
    )
  }

  async deleteEntry(module: LeadModule, key: ScrapeCoverageKey): Promise<boolean> {
    const normalized = normalizeKey(key)
    const rows = await query<{ id: string }>(
      `DELETE FROM scrape_coverage
       WHERE module = $1 AND locality = $2 AND rubro = $3
       RETURNING id`,
      [module, normalized.locality, normalized.rubro],
    )
    return rows.length > 0
  }
}

export const scrapeCoverageRepository = new ScrapeCoverageRepository()
