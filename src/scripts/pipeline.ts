/**
 * Script: pipeline
 * Ejecuta el pipeline completo: discover → enrich → outreach.
 *
 * Uso:
 *   npm run pipeline
 *   ts-node src/scripts/pipeline.ts
 *
 * Flags:
 *   --dry-run    Outreach en modo dry run
 *   --skip-discover  Saltar paso de descubrimiento (útil si ya tienes raw-leads.json)
 *   --skip-enrich    Saltar paso de enriquecimiento (útil si ya tienes enriched-leads.json)
 */

import '../config/env'
import fs from 'fs'
import path from 'path'
import { logger } from '../config/logger'
import { runDiscoverWorkflow } from '../workflows/discoverWorkflow'
import { runEnrichWorkflow } from '../workflows/enrichWorkflow'
import { runOutreachWorkflow } from '../workflows/outreachWorkflow'
import type { SearchParams } from '../types/lead'

// ── Búsquedas Parrillas: config.json → parrillas.searches ─────────────────────
const CONFIG_FILE = path.join(process.cwd(), 'src', 'data', 'config.json')

function loadSearches(): SearchParams[] {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
    const parrillas = raw?.parrillas
    if (parrillas && Array.isArray(parrillas.searches) && parrillas.searches.length > 0) {
      return parrillas.searches as SearchParams[]
    }
    if (Array.isArray(raw.searches) && raw.searches.length > 0) {
      return raw.searches as SearchParams[]
    }
  } catch { /* fallback */ }
  return [{ keyword: 'parrillas', location: 'Lanús' }]
}

const searches = loadSearches()

function parseArgs() {
  const args = process.argv.slice(2)
  return {
    dryRun: args.includes('--dry-run'),
    skipDiscover: args.includes('--skip-discover'),
    skipEnrich: args.includes('--skip-enrich'),
  }
}

async function main() {
  const { dryRun, skipDiscover, skipEnrich } = parseArgs()

  logger.info({ dryRun, skipDiscover, skipEnrich }, '🚀 Iniciando pipeline completo')

  const start = Date.now()

  try {
    // ── Paso 1: Descubrimiento ──────────────────────────────────────────────
    if (!skipDiscover) {
      logger.info('── PASO 1/3: Descubrimiento ──')
      const discoverResult = await runDiscoverWorkflow({ searches })
      logger.info(discoverResult, 'Descubrimiento finalizado')
    } else {
      logger.info('⏩ Saltando descubrimiento (--skip-discover)')
    }

    // ── Paso 2: Enriquecimiento ─────────────────────────────────────────────
    if (!skipEnrich) {
      logger.info('── PASO 2/3: Enriquecimiento ──')
      const enrichResult = await runEnrichWorkflow()
      logger.info(enrichResult, 'Enriquecimiento finalizado')
    } else {
      logger.info('⏩ Saltando enriquecimiento (--skip-enrich)')
    }

    // ── Paso 3: Outreach ────────────────────────────────────────────────────
    logger.info('── PASO 3/3: Outreach ──')
    const outreachResult = await runOutreachWorkflow({ dryRun, priority: 'all' })
    logger.info(outreachResult, 'Outreach finalizado')

    const elapsed = ((Date.now() - start) / 1000).toFixed(1)
    logger.info({ elapsed: `${elapsed}s` }, '✅ Pipeline completo ejecutado exitosamente')

    process.exit(0)
  } catch (error) {
    logger.error({ error }, '❌ Error en el pipeline')
    process.exit(1)
  }
}

main()
