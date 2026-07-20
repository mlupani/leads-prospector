import '../config/env'
import express from 'express'
import path from 'path'
import fs from 'fs'
import { exec } from 'child_process'
import { env } from '../config/env'
import { EmailService } from '../services/EmailService'
import { buildProposalEmail } from '../templates/emailTemplates'
import { buildWhatsAppMessage } from '../templates/whatsappTemplates'
import { exportToCsv, exportToJson } from '../utils/export'
import {
  DEFAULT_SOFTWARE_FACTORY_CONFIG,
  type SoftwareFactoryConfig,
} from '../utils/softwareFactoryConfig'
import { runMigrations } from '../db/migrate'
import { testConnection } from '../db/pool'
import {
  leadRepository,
  prospectLeadToDashboardLead,
  prospectLeadToParrillasLead,
} from '../repositories/LeadRepository'
import { parseLeadFilters } from './leadApiHelpers'
import { scrapeCoverageService } from '../services/ScrapeCoverageService'
import { softwareFactoryEmailOutreachService } from '../services/SoftwareFactoryEmailOutreachService'
import { getSoftwareFactoryTemplateCatalog, buildFictitiousTestEmail, EMAIL_TEMPLATE_REVISION, type SoftwareFactoryRubro } from '../templates/softwareFactoryEmailTemplates'
import type { LeadModule } from '../types/prospect-lead'
import type { EnrichedLead } from '../types/lead'
import type { MisProductosLead, MapsSearchInput } from '../types/mis-productos-lead'

const app = express()
const PORT = env.PORT
const HOST = env.HOST

const DATA_DIR = path.join(process.cwd(), 'src', 'data')
const CONFIG_FILE   = path.join(DATA_DIR, 'config.json')

/** Usa dist/ en producción; ts-node en desarrollo local. */
function buildScriptCommand(scriptName: string, args = ''): string {
  const distScript = path.join(process.cwd(), 'dist', 'scripts', `${scriptName}.js`)
  if (fs.existsSync(distScript)) {
    return `node "${distScript}"${args}`
  }
  return `npx ts-node "src/scripts/${scriptName}.ts"${args}`
}

function scrapersDisabled(res: express.Response): boolean {
  if (!env.DISABLE_SCRAPERS) return false
  res.status(403).json({
    error: 'Scrapers deshabilitados en este entorno. Corré el scraping en local apuntando a la misma DATABASE_URL (Neon).',
  })
  return true
}

interface ParrillasConfig {
  searches: Array<{ keyword: string; location: string }>
  waTemplate: string
}

interface MisproductosConfig {
  mapsSearches: MapsSearchInput[]
  waTemplate: string
}

interface AppConfig {
  parrillas: ParrillasConfig
  misproductos: MisproductosConfig
  softwarefactory: SoftwareFactoryConfig
}

const DEFAULT_CONFIG: AppConfig = {
  parrillas: {
    searches: [],
    waTemplate: '',
  },
  misproductos: {
    mapsSearches: [],
    waTemplate: '',
  },
  softwarefactory: DEFAULT_SOFTWARE_FACTORY_CONFIG,
}

app.use(express.json())

const emailService = new EmailService()

const VALID_TEST_RUBROS: SoftwareFactoryRubro[] = ['gimnasio', 'inmobiliaria', 'restaurante', 'hotel', 'estetica', 'admin_propiedades', 'concesionaria', 'alquiler_autos', 'seguridad', 'logistica', 'default']

function parseTestRubro(value: unknown): SoftwareFactoryRubro {
  const rubro = String(value ?? 'gimnasio').toLowerCase()
  return VALID_TEST_RUBROS.includes(rubro as SoftwareFactoryRubro)
    ? (rubro as SoftwareFactoryRubro)
    : 'gimnasio'
}

// GET /api/emails/smtp-check — diagnóstico de conexión SMTP
app.get('/api/emails/smtp-check', async (_req, res) => {
  try {
    const result = await emailService.verifyConnectionDetailed()
    res.status(result.ok ? 200 : 500).json({ ...result, templateRevision: EMAIL_TEMPLATE_REVISION })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error verificando SMTP'
    res.status(500).json({ ok: false, error: message })
  }
})

app.get('/api/software-factory/emails/test-preview', (req, res) => {
  const rubro = parseTestRubro(req.query.rubro)
  const content = buildFictitiousTestEmail(rubro)
  res.json({
    rubro,
    templateRevision: EMAIL_TEMPLATE_REVISION,
    subject: content.subject,
    html: content.html,
    text: content.text,
  })
})

app.get('/api/mis-productos/emails/test-preview', (req, res) => {
  const rubro = parseTestRubro(req.query.rubro)
  const content = buildFictitiousTestEmail(rubro)
  res.json({
    rubro,
    templateRevision: EMAIL_TEMPLATE_REVISION,
    subject: content.subject,
    html: content.html,
    text: content.text,
  })
})

// ── helpers ────────────────────────────────────────────────────────────────────

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T
  } catch {
    return fallback
  }
}

function writeJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8')
}

// ── API routes ─────────────────────────────────────────────────────────────────

// GET /api/dashboard/daily-contacts — KPI de contactos del día (todos los módulos)
app.get('/api/dashboard/daily-contacts', async (_req, res) => {
  try {
    const kpi = await leadRepository.getDailyContactKpi(
      env.DAILY_CONTACT_GOAL,
      env.DASHBOARD_TIMEZONE,
    )
    res.json(kpi)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error obteniendo KPI de contactos diarios' })
  }
})

// GET /api/leads — Parrillas desde PostgreSQL
app.get('/api/leads', async (_req, res) => {
  try {
    const dbLeads = await leadRepository.findByModule({ module: 'parrillas' })
    const config = readJson<AppConfig>(CONFIG_FILE, DEFAULT_CONFIG)
    const waTemplate = config.parrillas?.waTemplate ?? ''

    const merged = dbLeads.map((lead) => {
      const mapped = prospectLeadToParrillasLead(lead)
      const waPreparedMessage = waTemplate || buildWhatsAppMessage(mapped as EnrichedLead)
      return {
        ...mapped,
        waPreparedMessage,
        enSeguimiento: lead.enSeguimiento,
        seguimientoAt: lead.seguimientoAt,
      }
    })

    res.json(merged)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error leyendo leads desde PostgreSQL' })
  }
})

// GET /api/leads/:placeId/email-preview — genera HTML del email
app.get('/api/leads/:placeId/email-preview', async (req, res) => {
  const lead = await leadRepository.findByExternalId('parrillas', req.params.placeId)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }

  const enrichedLike = prospectLeadToParrillasLead(lead) as EnrichedLead
  const { subject, html } = buildProposalEmail(enrichedLike)
  res.json({ subject, html })
})

// POST /api/leads/:placeId/send-email — envía el email y marca contactado
app.post('/api/leads/:placeId/send-email', async (req, res) => {
  const { to, subject, html } = req.body as { to: string; subject: string; html: string }

  if (!to || !subject || !html) {
    res.status(400).json({ error: 'Faltan campos: to, subject, html' }); return
  }

  const lead = await leadRepository.findByExternalId('parrillas', req.params.placeId)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }

  const emailService = new EmailService()
  const result = await emailService.sendEmail({ to, subject, html })

  if (result.success) {
    await leadRepository.markContacted(lead.id, { contactChannel: 'email' })
    res.json({ ok: true, messageId: result.messageId })
  } else {
    res.status(500).json({ ok: false, error: result.error })
  }
})

// PATCH /api/leads/:placeId/contactado — marcar/desmarcar contacto (Parrillas)
app.patch('/api/leads/:placeId/contactado', async (req, res) => {
  const lead = await leadRepository.findByExternalId('parrillas', req.params.placeId)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  const { contactado } = req.body as { contactado?: boolean }
  const updated = await leadRepository.setContactado(lead.id, contactado ?? true)
  res.json({ ok: true, lead: updated })
})

// PATCH /api/leads/:placeId/seguimiento — marcar/desmarcar seguimiento (Parrillas)
app.patch('/api/leads/:placeId/seguimiento', async (req, res) => {
  const lead = await leadRepository.findByExternalId('parrillas', req.params.placeId)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  const { enSeguimiento } = req.body as { enSeguimiento?: boolean }
  const updated = await leadRepository.setEnSeguimiento(lead.id, enSeguimiento ?? true)
  if (!updated) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  const mapped = prospectLeadToParrillasLead(updated)
  res.json({ ok: true, lead: { ...mapped, enSeguimiento: updated.enSeguimiento } })
})

// DELETE /api/leads/:placeId — elimina lead Parrillas
app.delete('/api/leads/:placeId', async (req, res) => {
  const lead = await leadRepository.findByExternalId('parrillas', req.params.placeId)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }

  await leadRepository.deleteById(lead.id)
  res.json({ ok: true, removed: lead })
})

function normalizeConfig(raw: unknown): AppConfig {
  if (raw && typeof raw === 'object' && 'parrillas' in raw && 'misproductos' in raw) {
    const r = raw as Record<string, unknown>
    const sf = r.softwarefactory as Record<string, unknown> | undefined
    return {
      parrillas: {
        searches: Array.isArray((r.parrillas as Record<string, unknown>)?.searches)
          ? (r.parrillas as ParrillasConfig).searches
          : DEFAULT_CONFIG.parrillas.searches,
        waTemplate: typeof (r.parrillas as Record<string, unknown>)?.waTemplate === 'string'
          ? (r.parrillas as ParrillasConfig).waTemplate
          : DEFAULT_CONFIG.parrillas.waTemplate,
      },
      misproductos: {
        mapsSearches: Array.isArray((r.misproductos as Record<string, unknown>)?.mapsSearches)
          ? (r.misproductos as MisproductosConfig).mapsSearches
          : DEFAULT_CONFIG.misproductos.mapsSearches,
        waTemplate: typeof (r.misproductos as Record<string, unknown>)?.waTemplate === 'string'
          ? (r.misproductos as MisproductosConfig).waTemplate
          : DEFAULT_CONFIG.misproductos.waTemplate,
      },
      softwarefactory: {
        zones: Array.isArray(sf?.zones) && sf.zones.length > 0
          ? sf.zones.map(String)
          : DEFAULT_CONFIG.softwarefactory.zones,
        businessTypes: Array.isArray(sf?.businessTypes) && sf.businessTypes.length > 0
          ? sf.businessTypes.map(String)
          : DEFAULT_CONFIG.softwarefactory.businessTypes,
        maxResultsPerSearch: typeof sf?.maxResultsPerSearch === 'number'
          ? sf.maxResultsPerSearch
          : DEFAULT_CONFIG.softwarefactory.maxResultsPerSearch,
        waTemplate: typeof sf?.waTemplate === 'string'
          ? sf.waTemplate
          : DEFAULT_CONFIG.softwarefactory.waTemplate,
      },
    }
  }
  // Migrar formato antiguo (searches + mapsSearches + waTemplate en raíz)
  const legacy = raw as Record<string, unknown> | null
  if (legacy && typeof legacy === 'object') {
    return {
      parrillas: {
        searches: Array.isArray(legacy.searches) ? legacy.searches as ParrillasConfig['searches'] : DEFAULT_CONFIG.parrillas.searches,
        waTemplate: typeof legacy.waTemplate === 'string' ? legacy.waTemplate : DEFAULT_CONFIG.parrillas.waTemplate,
      },
      misproductos: {
        mapsSearches: Array.isArray(legacy.mapsSearches) ? legacy.mapsSearches as MapsSearchInput[] : DEFAULT_CONFIG.misproductos.mapsSearches,
        waTemplate: typeof legacy.waTemplate === 'string' ? legacy.waTemplate : DEFAULT_CONFIG.misproductos.waTemplate,
      },
      softwarefactory: DEFAULT_CONFIG.softwarefactory,
    }
  }
  return DEFAULT_CONFIG
}

// GET /api/config — devuelve la configuración completa (parrillas + misproductos)
app.get('/api/config', (_req, res) => {
  const raw = readJson<unknown>(CONFIG_FILE, DEFAULT_CONFIG)
  const config = normalizeConfig(raw)
  res.json(config)
})

// POST /api/config — guarda configuración completa (merge parcial)
app.post('/api/config', (req, res) => {
  const body = req.body as Partial<AppConfig>
  const current = normalizeConfig(readJson<unknown>(CONFIG_FILE, DEFAULT_CONFIG))

  const config: AppConfig = {
    parrillas: body.parrillas ?? current.parrillas,
    misproductos: body.misproductos ?? current.misproductos,
    softwarefactory: body.softwarefactory ?? current.softwarefactory,
  }
  writeJson(CONFIG_FILE, config)
  res.json({ ok: true })
})

// GET /api/parrillas/config — configuración solo Parrillas
app.get('/api/parrillas/config', (_req, res) => {
  const raw = readJson<unknown>(CONFIG_FILE, DEFAULT_CONFIG)
  res.json(normalizeConfig(raw).parrillas)
})

// POST /api/parrillas/config — guardar solo Parrillas (searches + waTemplate)
app.post('/api/parrillas/config', (req, res) => {
  const { searches, waTemplate } = req.body as Partial<ParrillasConfig>
  const current = normalizeConfig(readJson<unknown>(CONFIG_FILE, DEFAULT_CONFIG))
  const config: AppConfig = {
    ...current,
    parrillas: {
      searches: Array.isArray(searches) ? searches : current.parrillas.searches,
      waTemplate: typeof waTemplate === 'string' ? waTemplate : current.parrillas.waTemplate,
    },
  }
  writeJson(CONFIG_FILE, config)
  res.json({ ok: true })
})

// ── Rutas Mis Productos ────────────────────────────────────────────────────────

// GET /api/mis-productos/leads — PostgreSQL
app.get('/api/mis-productos/leads', async (req, res) => {
  try {
    const leads = await leadRepository.findByModule(parseLeadFilters(req, 'misproductos'))
    res.json(leads.map(prospectLeadToDashboardLead))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error leyendo leads' })
  }
})

// GET /api/mis-productos/stats
app.get('/api/mis-productos/stats', async (_req, res) => {
  try {
    const stats = await leadRepository.getStats('misproductos')
    const leads = await leadRepository.findByModule({ module: 'misproductos' })
    res.json({
      ...stats,
      topCategories: getTopValues(leads.map((l) => l.category ?? 'Sin categoría'), 5),
      topCities: getTopValues(leads.map((l) => l.city ?? 'Sin ciudad'), 5),
      topOpportunityReasons: getTopValues(leads.flatMap((l) => l.opportunityReason), 5),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error obteniendo estadísticas' })
  }
})

// DELETE /api/mis-productos/leads/:id
app.delete('/api/mis-productos/leads/:id', async (req, res) => {
  const removed = await leadRepository.findById(req.params.id)
  if (!removed) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  await leadRepository.deleteById(req.params.id)
  res.json({ ok: true, removed: prospectLeadToDashboardLead(removed) })
})

// PATCH /api/mis-productos/leads/:id
app.patch('/api/mis-productos/leads/:id', async (req, res) => {
  const updates = req.body as {
    leadScore?: number
    leadTemperature?: MisProductosLead['leadTemperature']
    opportunityReason?: MisProductosLead['opportunityReason']
    contactado?: boolean
    enSeguimiento?: boolean
  }
  const lead = await leadRepository.updateLeadFields(req.params.id, updates)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  res.json({ ok: true, lead: prospectLeadToDashboardLead(lead) })
})

app.patch('/api/mis-productos/leads/:id/seguimiento', async (req, res) => {
  const { enSeguimiento } = req.body as { enSeguimiento?: boolean }
  const lead = await leadRepository.setEnSeguimiento(req.params.id, enSeguimiento ?? true)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  res.json({ ok: true, lead: prospectLeadToDashboardLead(lead) })
})

app.get('/api/mis-productos/emails/templates', (_req, res) => {
  res.json(getSoftwareFactoryTemplateCatalog())
})

app.get('/api/mis-productos/emails/batch-preview', async (_req, res) => {
  try {
    const preview = await softwareFactoryEmailOutreachService.buildPreview('misproductos')
    res.json(preview)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error generando vista previa de emails' })
  }
})

app.post('/api/mis-productos/emails/send-batch', async (req, res) => {
  const { dryRun, limit, onlyLeadIds } = req.body as {
    dryRun?: boolean
    limit?: number
    onlyLeadIds?: string[]
  }

  try {
    const result = await softwareFactoryEmailOutreachService.sendBatch('misproductos', {
      dryRun: dryRun === true,
      limit: typeof limit === 'number' ? limit : undefined,
      onlyLeadIds: Array.isArray(onlyLeadIds) ? onlyLeadIds.map(String) : undefined,
    })
    res.json({ ok: true, ...result })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error enviando emails'
    console.error(err)
    res.status(500).json({ ok: false, error: message })
  }
})

app.post('/api/mis-productos/emails/send-test', async (req, res) => {
  const { to, rubro } = req.body as { to?: string; rubro?: string }

  if (!to?.trim()) {
    res.status(400).json({ ok: false, error: 'Ingresá una dirección de email' })
    return
  }

  try {
    const result = await softwareFactoryEmailOutreachService.sendTestEmail(
      to,
      parseTestRubro(rubro),
    )
    if (!result.success) {
      res.status(500).json({ ok: false, ...result })
      return
    }
    res.json({ ok: true, ...result })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error enviando email de prueba'
    console.error(err)
    res.status(500).json({ ok: false, error: message })
  }
})

// GET /api/mis-productos/export/csv
app.get('/api/mis-productos/export/csv', async (_req, res) => {
  const leads = (await leadRepository.findByModule({ module: 'misproductos' }))
    .map(prospectLeadToDashboardLead)
  const timestamp = Date.now()
  const csvPath = path.join(DATA_DIR, `mis-productos-export-${timestamp}.csv`)
  try {
    exportToCsv(leads, csvPath)
    res.download(csvPath, `mis-productos-leads-${timestamp}.csv`, (err) => {
      if (err) console.error('Error enviando CSV:', err)
      fs.unlink(csvPath, () => {})
    })
  } catch {
    res.status(500).json({ error: 'Error exportando CSV' })
  }
})

// GET /api/mis-productos/export/json
app.get('/api/mis-productos/export/json', async (_req, res) => {
  const leads = (await leadRepository.findByModule({ module: 'misproductos' }))
    .map(prospectLeadToDashboardLead)
  const timestamp = Date.now()
  const jsonPath = path.join(DATA_DIR, `mis-productos-export-${timestamp}.json`)

  try {
    exportToJson(leads, jsonPath)
    res.download(jsonPath, `mis-productos-leads-${timestamp}.json`, (err) => {
      if (err) console.error('Error enviando JSON:', err)
      fs.unlink(jsonPath, () => {})
    })
  } catch {
    res.status(500).json({ error: 'Error exportando JSON' })
  }
})

// GET /api/mis-productos/config — configuración solo Mis Productos
app.get('/api/mis-productos/config', (_req, res) => {
  const raw = readJson<unknown>(CONFIG_FILE, DEFAULT_CONFIG)
  res.json(normalizeConfig(raw).misproductos)
})

// POST /api/mis-productos/config — guardar Mis Productos (mapsSearches + waTemplate)
app.post('/api/mis-productos/config', (req, res) => {
  const { mapsSearches, waTemplate } = req.body as { mapsSearches?: MapsSearchInput[]; waTemplate?: string }
  const current = normalizeConfig(readJson<unknown>(CONFIG_FILE, DEFAULT_CONFIG))
  const config: AppConfig = {
    ...current,
    misproductos: {
      mapsSearches: Array.isArray(mapsSearches) ? mapsSearches : current.misproductos.mapsSearches,
      waTemplate: typeof waTemplate === 'string' ? waTemplate : current.misproductos.waTemplate,
    },
  }
  writeJson(CONFIG_FILE, config)
  res.json({ ok: true })
})

// GET /api/mis-productos/scrape — lanza el scraper via SSE
app.get('/api/mis-productos/scrape', (req, res) => {
  if (scrapersDisabled(res)) return
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  const heartbeat = setInterval(() => { res.write(': ping\n\n') }, 15_000)

  const skipEnrichment = req.query.skipEnrichment === 'true' ? ' --skip-enrichment' : ''
  const skipWebAnalysis = req.query.skipWebAnalysis === 'true' ? ' --skip-web-analysis' : ''
  const discoverySourceRaw = (req.query.discoverySource as string) || 'maps'
  const discoverySource = String(discoverySourceRaw).trim().toLowerCase() === 'instagram' ? 'instagram' : 'maps'
  const discoveryFlag = ` --discovery-source=${discoverySource}`
  const enrichmentSource = (req.query.enrichmentSource as string) || 'google'
  const validEnrich = ['google', 'none'].includes(enrichmentSource) ? enrichmentSource : 'google'
  const enrichmentFlag = discoverySource === 'maps' ? ` --enrichment-source=${validEnrich}` : ''
  const forceFlag = req.query.force === 'true' ? ' --force' : ''

  const child = exec(
    buildScriptCommand(
      'scrape-maps',
      `${discoveryFlag}${skipEnrichment}${skipWebAnalysis}${enrichmentFlag}${forceFlag}`,
    ),
    { cwd: process.cwd(), maxBuffer: 10 * 1024 * 1024 },
  )

  child.stdout?.on('data', (data: string) => {
    res.write(`data: ${JSON.stringify({ type: 'log', msg: data })}\n\n`)
  })
  child.stderr?.on('data', (data: string) => {
    res.write(`data: ${JSON.stringify({ type: 'log', msg: data })}\n\n`)
  })
  child.on('close', (code) => {
    clearInterval(heartbeat)
    res.write(`data: ${JSON.stringify({ type: 'done', code })}\n\n`)
    res.end()
  })

  res.on('close', () => {
    clearInterval(heartbeat)
    child.kill()
  })
})

// ── Rutas Software Factory ─────────────────────────────────────────────────────

app.get('/api/software-factory/leads', async (req, res) => {
  try {
    const leads = await leadRepository.findByModule(parseLeadFilters(req, 'softwarefactory'))
    res.json(leads.map(prospectLeadToDashboardLead))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error leyendo leads' })
  }
})

app.get('/api/software-factory/stats', async (_req, res) => {
  try {
    const stats = await leadRepository.getStats('softwarefactory')
    const leads = await leadRepository.findByModule({ module: 'softwarefactory' })
    res.json({
      ...stats,
      topCategories: getTopValues(leads.map((l) => l.category ?? l.searchCategory ?? 'Sin categoría'), 5),
      topCities: getTopValues(leads.map((l) => l.city ?? 'Sin ciudad'), 5),
      topOpportunityReasons: getTopValues(leads.flatMap((l) => l.opportunityReason), 5),
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error obteniendo estadísticas' })
  }
})

app.delete('/api/software-factory/leads/:id', async (req, res) => {
  const removed = await leadRepository.findById(req.params.id)
  if (!removed) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  await leadRepository.deleteById(req.params.id)
  res.json({ ok: true, removed: prospectLeadToDashboardLead(removed) })
})

app.patch('/api/software-factory/leads/:id/contactado', async (req, res) => {
  const { contactado } = req.body as { contactado?: boolean }
  const lead = await leadRepository.setContactado(req.params.id, contactado ?? true)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  res.json({ ok: true, lead: prospectLeadToDashboardLead(lead) })
})

app.patch('/api/software-factory/leads/:id/seguimiento', async (req, res) => {
  const { enSeguimiento } = req.body as { enSeguimiento?: boolean }
  const lead = await leadRepository.setEnSeguimiento(req.params.id, enSeguimiento ?? true)
  if (!lead) { res.status(404).json({ error: 'Lead no encontrado' }); return }
  res.json({ ok: true, lead: prospectLeadToDashboardLead(lead) })
})

app.get('/api/software-factory/emails/templates', (_req, res) => {
  res.json(getSoftwareFactoryTemplateCatalog())
})

app.get('/api/software-factory/emails/batch-preview', async (_req, res) => {
  try {
    const preview = await softwareFactoryEmailOutreachService.buildPreview('softwarefactory')
    res.json(preview)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error generando vista previa de emails' })
  }
})

app.post('/api/software-factory/emails/send-batch', async (req, res) => {
  const { dryRun, limit, onlyLeadIds } = req.body as {
    dryRun?: boolean
    limit?: number
    onlyLeadIds?: string[]
  }

  try {
    const result = await softwareFactoryEmailOutreachService.sendBatch('softwarefactory', {
      dryRun: dryRun === true,
      limit: typeof limit === 'number' ? limit : undefined,
      onlyLeadIds: Array.isArray(onlyLeadIds) ? onlyLeadIds.map(String) : undefined,
    })
    res.json({ ok: true, ...result })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error enviando emails'
    console.error(err)
    res.status(500).json({ ok: false, error: message })
  }
})

app.post('/api/software-factory/emails/send-test', async (req, res) => {
  const { to, rubro } = req.body as { to?: string; rubro?: string }

  if (!to?.trim()) {
    res.status(400).json({ ok: false, error: 'Ingresá una dirección de email' })
    return
  }

  try {
    const result = await softwareFactoryEmailOutreachService.sendTestEmail(
      to,
      parseTestRubro(rubro),
    )
    if (!result.success) {
      res.status(500).json({ ok: false, ...result })
      return
    }
    res.json({ ok: true, ...result })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error enviando email de prueba'
    console.error(err)
    res.status(500).json({ ok: false, error: message })
  }
})

app.get('/api/software-factory/export/csv', async (_req, res) => {
  const leads = (await leadRepository.findByModule({ module: 'softwarefactory' }))
    .map(prospectLeadToDashboardLead)
  const timestamp = Date.now()
  const csvPath = path.join(DATA_DIR, `software-factory-export-${timestamp}.csv`)
  try {
    exportToCsv(leads, csvPath)
    res.download(csvPath, `software-factory-leads-${timestamp}.csv`, (err) => {
      if (err) console.error('Error enviando CSV:', err)
      fs.unlink(csvPath, () => {})
    })
  } catch {
    res.status(500).json({ error: 'Error exportando CSV' })
  }
})

app.get('/api/software-factory/config', (_req, res) => {
  const raw = readJson<unknown>(CONFIG_FILE, DEFAULT_CONFIG)
  res.json(normalizeConfig(raw).softwarefactory)
})

app.post('/api/software-factory/config', (req, res) => {
  const body = req.body as Partial<SoftwareFactoryConfig>
  const current = normalizeConfig(readJson<unknown>(CONFIG_FILE, DEFAULT_CONFIG))
  const config: AppConfig = {
    ...current,
    softwarefactory: {
      zones: Array.isArray(body.zones) ? body.zones.map(String) : current.softwarefactory.zones,
      businessTypes: Array.isArray(body.businessTypes)
        ? body.businessTypes.map(String)
        : current.softwarefactory.businessTypes,
      maxResultsPerSearch: typeof body.maxResultsPerSearch === 'number'
        ? body.maxResultsPerSearch
        : current.softwarefactory.maxResultsPerSearch,
      waTemplate: typeof body.waTemplate === 'string'
        ? body.waTemplate
        : current.softwarefactory.waTemplate,
    },
  }
  writeJson(CONFIG_FILE, config)
  res.json({ ok: true })
})

const VALID_MODULES: LeadModule[] = ['parrillas', 'misproductos', 'softwarefactory']

function parseModuleParam(value: unknown): LeadModule | null {
  const module = String(value ?? '').trim().toLowerCase()
  return VALID_MODULES.includes(module as LeadModule) ? (module as LeadModule) : null
}

app.get('/api/scrape-coverage', async (req, res) => {
  const module = parseModuleParam(req.query.module)
  if (!module) {
    res.status(400).json({ error: 'module inválido' })
    return
  }
  try {
    const coverage = await scrapeCoverageService.listByModule(module)
    res.json(coverage)
  } catch (err) {
    res.status(500).json({ error: String(err) })
  }
})

app.delete('/api/scrape-coverage', async (req, res) => {
  const module = parseModuleParam(req.body?.module ?? req.query.module)
  const locality = String(req.body?.locality ?? req.query.locality ?? '').trim()
  const rubro = String(req.body?.rubro ?? req.query.rubro ?? '').trim()
  if (!module || !rubro) {
    res.status(400).json({ error: 'module y rubro son requeridos' })
    return
  }
  try {
    const deleted = await scrapeCoverageService.clearEntry(module, locality, rubro)
    res.json({ ok: deleted })
  } catch (err) {
    res.status(500).json({ error: String(err) })
  }
})

app.get('/api/software-factory/scrape', (req, res) => {
  if (scrapersDisabled(res)) return
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  const heartbeat = setInterval(() => { res.write(': ping\n\n') }, 15_000)

  const skipEnrichment = req.query.skipEnrichment === 'true' ? ' --skip-enrichment' : ''
  const skipWebAnalysis = req.query.skipWebAnalysis === 'true' ? ' --skip-web-analysis' : ''
  const enrichmentSource = (req.query.enrichmentSource as string) || 'google'
  const validEnrich = ['google', 'none'].includes(enrichmentSource) ? enrichmentSource : 'google'
  const enrichmentFlag = ` --enrichment-source=${validEnrich}`

  const keywordRaw = typeof req.query.keyword === 'string' ? req.query.keyword.trim() : ''
  const locationRaw = typeof req.query.location === 'string' ? req.query.location.trim() : ''
  const keyword = keywordRaw ? ` --keyword="${keywordRaw.replace(/"/g, '\\"')}"` : ''
  const location = locationRaw ? ` --location="${locationRaw.replace(/"/g, '\\"')}"` : ''
  const forceFlag = req.query.force === 'true' ? ' --force' : ''

  const child = exec(
    buildScriptCommand(
      'scrape-software-factory',
      `${keyword}${location}${skipEnrichment}${skipWebAnalysis}${enrichmentFlag}${forceFlag}`,
    ),
    { cwd: process.cwd(), maxBuffer: 10 * 1024 * 1024 },
  )

  child.stdout?.on('data', (data: string) => {
    res.write(`data: ${JSON.stringify({ type: 'log', msg: data })}\n\n`)
  })
  child.stderr?.on('data', (data: string) => {
    res.write(`data: ${JSON.stringify({ type: 'log', msg: data })}\n\n`)
  })
  child.on('close', (code) => {
    clearInterval(heartbeat)
    res.write(`data: ${JSON.stringify({ type: 'done', code })}\n\n`)
    res.end()
  })

  res.on('close', () => {
    clearInterval(heartbeat)
    child.kill()
  })
})

function getTopValues(arr: string[], limit: number): Array<{ value: string; count: number }> {
  const counts = new Map<string, number>()
  for (const item of arr) {
    if (item) counts.set(item, (counts.get(item) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value, count]) => ({ value, count }))
}

// GET /api/parrillas/export/csv
app.get('/api/parrillas/export/csv', async (_req, res) => {
  const leads = (await leadRepository.findByModule({ module: 'parrillas' }))
    .map(prospectLeadToParrillasLead)
  const timestamp = Date.now()
  const csvPath = path.join(DATA_DIR, `parrillas-export-${timestamp}.csv`)
  try {
    const header = 'Nombre,Dirección,Ciudad,Categoría,Rubro búsqueda,Teléfono,Email,Sitio Web,Instagram,Rating,Reseñas,Contactado,Canal preferido,WhatsApp Link'
    const rows = leads.map((l) =>
      [l.name, l.address ?? '', l.city ?? '', l.category ?? '', l.searchQuery ?? '', l.phone ?? '', l.email ?? '', l.website ?? '', l.instagramUrl ?? '', l.rating ?? '', l.totalReviews ?? '', l.contactado ? 'Sí' : 'No', l.preferredChannel ?? '', l.waLink ?? '']
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    )
    fs.writeFileSync(csvPath, '\uFEFF' + header + '\n' + rows.join('\n'), 'utf-8')
    res.download(csvPath, `parrillas-leads-${timestamp}.csv`, (err) => {
      if (err) console.error('Error enviando CSV:', err)
      fs.unlink(csvPath, () => {})
    })
  } catch (err) {
    res.status(500).json({ error: 'Error exportando CSV' })
  }
})

// GET /api/parrillas/stats — PostgreSQL
app.get('/api/parrillas/stats', async (_req, res) => {
  try {
    const stats = await leadRepository.getStats('parrillas')
    res.json({
      total: stats.total,
      withWhatsApp: stats.withWhatsapp,
      withEmail: stats.withEmail,
      noContact: stats.noContactado,
      contactado: stats.contactado,
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Error obteniendo estadísticas' })
  }
})

// GET /api/parrillas/scrape — lanza discover (Parrillas) via SSE
app.get('/api/parrillas/scrape', (_req, res) => {
  if (scrapersDisabled(res)) return
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  const heartbeat = setInterval(() => { res.write(': ping\n\n') }, 15_000)

  const child = exec(buildScriptCommand('discover'), {
    cwd: process.cwd(),
    maxBuffer: 10 * 1024 * 1024,
  })

  child.stdout?.on('data', (data: string) => {
    res.write(`data: ${JSON.stringify({ type: 'log', msg: data })}\n\n`)
  })
  child.stderr?.on('data', (data: string) => {
    res.write(`data: ${JSON.stringify({ type: 'log', msg: data })}\n\n`)
  })
  child.on('close', (code) => {
    clearInterval(heartbeat)
    res.write(`data: ${JSON.stringify({ type: 'done', code })}\n\n`)
    res.end()
  })

  res.on('close', () => {
    clearInterval(heartbeat)
    child.kill()
  })
})

// GET /api/pipeline — corre npm run pipeline --dry-run con SSE (Parrillas pipeline completo)
app.get('/api/pipeline', (_req, res) => {
  if (scrapersDisabled(res)) return
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()

  // Heartbeat cada 15s para mantener la conexión viva
  const heartbeat = setInterval(() => {
    res.write(': ping\n\n')
  }, 15_000)

  const child = exec(buildScriptCommand('pipeline', ' --dry-run'), {
    cwd: process.cwd(),
    maxBuffer: 10 * 1024 * 1024,
  })

  child.stdout?.on('data', (data: string) => {
    res.write(`data: ${JSON.stringify({ type: 'log', msg: data })}\n\n`)
  })
  child.stderr?.on('data', (data: string) => {
    res.write(`data: ${JSON.stringify({ type: 'log', msg: data })}\n\n`)
  })
  child.on('close', (code) => {
    clearInterval(heartbeat)
    res.write(`data: ${JSON.stringify({ type: 'done', code })}\n\n`)
    res.end()
  })

  res.on('close', () => {
    clearInterval(heartbeat)
    child.kill()
  })
})

// ── Archivos estáticos (CSS, JS, imágenes) ─────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public'), { index: false }))

// ── Serve index.html para cualquier ruta no-API ────────────────────────────────
app.get('/{*path}', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'))
})

app.listen(PORT, HOST, async () => {
  try {
    const ok = await testConnection()
    if (!ok) {
      console.error('\n  ❌ No se pudo conectar a PostgreSQL. Verificá DATABASE_URL (Neon/local).\n')
      process.exit(1)
    }
    await runMigrations()
    console.log(`\n  🚀 Dashboard corriendo en http://${HOST}:${PORT}`)
    console.log('  🐘 PostgreSQL conectado\n')
  } catch (err) {
    console.error('\n  ❌ Error iniciando base de datos:', err, '\n')
    process.exit(1)
  }
})
