import fs from 'fs'
import path from 'path'
import { logger } from '../config/logger'
import { EmailService } from '../services/EmailService'
import { WhatsAppService } from '../services/WhatsAppService'
import { readJsonFile, appendToJsonFile } from '../utils/persistence'
import { rateLimit } from '../utils/retry'
import { buildProposalEmail } from '../templates/emailTemplates'
import { buildWhatsAppMessage } from '../templates/whatsappTemplates'
import { leadRepository } from '../repositories/LeadRepository'
import type { EnrichedLead, OutreachResult } from '../types/lead'

const CONFIG_FILE = path.join(process.cwd(), 'src', 'data', 'config.json')

function getParrillasWaTemplate(): string {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
    const t = raw?.parrillas?.waTemplate
    if (typeof t === 'string' && t.trim()) return t
  } catch { /* ignore */ }
  return ''
}

export interface OutreachWorkflowOptions {
  /** Solo procesar leads de cierta prioridad */
  priority?: 'high' | 'medium' | 'low' | 'all'
  /** Límite máximo de envíos en esta ejecución */
  limit?: number
  /** Ejecutar en modo dry-run (no envía, solo loguea) */
  dryRun?: boolean
}

export interface OutreachWorkflowResult {
  total: number
  sent: number
  failed: number
  skipped: number
}

/**
 * Workflow de outreach.
 * Lee enriched-leads.json y ejecuta los envíos según el canal preferido.
 */
export async function runOutreachWorkflow(
  options: OutreachWorkflowOptions = {},
): Promise<OutreachWorkflowResult> {
  const { priority = 'all', limit, dryRun = false } = options

  logger.info({ priority, limit, dryRun }, '▶ Iniciando workflow de outreach')

  const enrichedLeads = await readJsonFile<EnrichedLead[]>('enriched-leads.json', [])

  if (enrichedLeads.length === 0) {
    logger.warn('No hay leads enriquecidos. Ejecuta primero el workflow de enriquecimiento.')
    return { total: 0, sent: 0, failed: 0, skipped: 0 }
  }

  // Filtrar por prioridad
  const filtered = priority === 'all'
    ? enrichedLeads
    : enrichedLeads.filter((l) => l.priority === priority)

  // Filtrar leads sin contacto útil
  const withContact = filtered.filter((l) => l.preferredChannel !== 'none')

  // Aplicar límite
  const toProcess = limit ? withContact.slice(0, limit) : withContact

  logger.info(
    { total: enrichedLeads.length, withContact: withContact.length, toProcess: toProcess.length },
    'Leads a procesar',
  )

  if (dryRun) {
    logger.info('Modo DRY RUN activado. No se realizarán envíos reales.')
  }

  const emailService = new EmailService()
  const whatsappService = new WhatsAppService()
  const parrillasWaTemplate = getParrillasWaTemplate()

  // Verificar conexión SMTP antes de intentar envíos de email
  const leadsWithEmail = toProcess.filter((l) => l.preferredChannel === 'email')
  if (leadsWithEmail.length > 0 && !dryRun) {
    const smtpOk = await emailService.verifyConnection()
    if (!smtpOk) {
      logger.error('No se pudo verificar la conexión SMTP. Saltando envíos de email.')
    }
  }

  const results: OutreachResult[] = []
  let sent = 0
  let failed = 0
  let skipped = 0

  for (const lead of toProcess) {
    const result = await processLead(lead, emailService, whatsappService, dryRun, parrillasWaTemplate)
    results.push(result)

    if (result.status === 'sent') sent++
    else if (result.status === 'failed') failed++
    else skipped++

    await rateLimit()
  }

  // Persistir resultados
  const { total } = await appendToJsonFile<OutreachResult>(
    'outreach-results.json',
    results,
    'placeId',
  )

  logger.info(
    { sent, failed, skipped, total },
    '✅ Outreach completado. Resultados guardados en outreach-results.json',
  )

  // Exportar lista de WhatsApp para envío semi-manual
  const waList = results.filter((r) => r.channel === 'whatsapp' && r.waLink)
  if (waList.length > 0) {
    const { writeJsonFile } = await import('../utils/persistence')
    await writeJsonFile('whatsapp-queue.json', waList)
    logger.info({ count: waList.length }, '📱 Lista de WhatsApp exportada en whatsapp-queue.json')
  }

  return { total: toProcess.length, sent, failed, skipped }
}

function buildParrillasWaMessage(lead: EnrichedLead, template: string): string {
  if (!template.trim()) return buildWhatsAppMessage(lead, 'proposal')
  return template
    .replace(/\{\{nombre\}\}/gi, lead.name)
    .replace(/\{\{negocio\}\}/gi, lead.name)
    .replace(/\{\{ciudad\}\}/gi, lead.city ?? lead.neighborhood ?? '')
    .replace(/\{\{categoria\}\}/gi, lead.category ?? 'negocio')
}

async function processLead(
  lead: EnrichedLead,
  emailService: EmailService,
  whatsappService: WhatsAppService,
  dryRun: boolean,
  parrillasWaTemplate: string,
): Promise<OutreachResult> {
  const baseResult = {
    placeId: lead.placeId,
    leadName: lead.name,
    channel: lead.preferredChannel,
    attemptedAt: new Date().toISOString(),
  }

  if (lead.preferredChannel === 'none') {
    return { ...baseResult, status: 'no_contact' }
  }

  // ── WhatsApp ──────────────────────────────────────────────────────────────
  if (lead.preferredChannel === 'whatsapp') {
    const message = parrillasWaTemplate
      ? buildParrillasWaMessage(lead, parrillasWaTemplate)
      : buildWhatsAppMessage(lead, 'proposal')

    if (dryRun) {
      logger.info(
        { leadName: lead.name, waLink: lead.waLink, message },
        '[DRY RUN] WhatsApp preparado',
      )
      return {
        ...baseResult,
        status: 'sent',
        sentTo: lead.phoneNormalized,
        waLink: lead.waLink,
        waPreparedMessage: message,
      }
    }

    const result = await whatsappService.sendMessage(lead, message)
    return {
      ...baseResult,
      status: result.success ? 'sent' : 'failed',
      sentTo: lead.phoneNormalized,
      waLink: lead.waLink,
      waPreparedMessage: message,
      errorMessage: result.error,
    }
  }

  // ── Email ─────────────────────────────────────────────────────────────────
  if (lead.preferredChannel === 'email' && lead.emails.length > 0) {
    const emailPayload = buildProposalEmail(lead)
    const to = lead.emails[0]

    if (dryRun) {
      logger.info(
        { leadName: lead.name, to, subject: emailPayload.subject },
        '[DRY RUN] Email preparado',
      )
      return { ...baseResult, status: 'sent', sentTo: to }
    }

    const result = await emailService.sendEmail({ to, ...emailPayload })
    if (result.success && !dryRun) {
      const dbLead = await leadRepository.findByExternalId('parrillas', lead.placeId)
      if (dbLead) {
        await leadRepository.markContacted(dbLead.id, { contactChannel: 'email' })
      }
    }
    return {
      ...baseResult,
      status: result.success ? 'sent' : 'failed',
      sentTo: to,
      errorMessage: result.error,
    }
  }

  return { ...baseResult, status: 'skipped' }
}
