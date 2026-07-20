import { env } from '../config/env'
import { logger } from '../config/logger'
import { leadRepository } from '../repositories/LeadRepository'
import { EmailService } from './EmailService'
import {
  buildSoftwareFactoryEmail,
  buildFictitiousTestEmail,
  EMAIL_TEMPLATE_REVISION,
  FICTITIOUS_BUSINESSES,
  getLeadRecipientEmail,
  resolveSoftwareFactoryRubro,
  type SoftwareFactoryRubro,
} from '../templates/softwareFactoryEmailTemplates'
import { getLeadEmails } from '../utils/emailContacts'
import { rateLimit } from '../utils/retry'
import type { LeadModule, ProspectLead } from '../types/prospect-lead'

export interface BatchEmailPreviewItem {
  id: string
  businessName: string
  email: string
  rubro: SoftwareFactoryRubro
  subject: string
  city?: string
  contactado: boolean
}

export interface BatchEmailPreview {
  module: LeadModule
  fromEmail: string
  fromName: string
  eligible: number
  skippedNoEmail: number
  skippedAlreadyContacted: number
  byRubro: Record<SoftwareFactoryRubro, number>
  samples: BatchEmailPreviewItem[]
}

export interface BatchEmailSendResult {
  module: LeadModule
  dryRun: boolean
  attempted: number
  sent: number
  failed: number
  skipped: number
  errors: Array<{ id: string; businessName: string; error: string }>
  sentLeads: Array<{ id: string; businessName: string; email: string; subject: string }>
}

export interface BatchEmailSendOptions {
  dryRun?: boolean
  limit?: number
  onlyLeadIds?: string[]
}

function isEligibleForBatchEmail(lead: ProspectLead): boolean {
  return getLeadEmails(lead).length > 0 && !lead.contactado
}

export interface TestEmailSendResult {
  success: boolean
  to: string
  rubro: SoftwareFactoryRubro
  businessName: string
  subject: string
  templateRevision: number
  messageId?: string
  error?: string
}

export class SoftwareFactoryEmailOutreachService {
  constructor(private readonly emailService = new EmailService()) {}

  async buildPreview(module: LeadModule): Promise<BatchEmailPreview> {
    const leads = await leadRepository.findByModule({ module })

    const byRubro: Record<SoftwareFactoryRubro, number> = {
      gimnasio: 0,
      inmobiliaria: 0,
      restaurante: 0,
      hotel: 0,
      estetica: 0,
      admin_propiedades: 0,
      concesionaria: 0,
      alquiler_autos: 0,
      seguridad: 0,
      logistica: 0,
      default: 0,
    }

    let skippedNoEmail = 0
    let skippedAlreadyContacted = 0
    const eligibleLeads: ProspectLead[] = []

    for (const lead of leads) {
      if (getLeadEmails(lead).length === 0) {
        skippedNoEmail++
        continue
      }
      if (lead.contactado) {
        skippedAlreadyContacted++
        continue
      }
      eligibleLeads.push(lead)
      const rubro = resolveSoftwareFactoryRubro(lead.category, lead.searchCategory)
      byRubro[rubro]++
    }

    const samples = eligibleLeads.slice(0, 8).map((lead) => {
      const email = getLeadRecipientEmail(lead)!
      const content = buildSoftwareFactoryEmail(lead)
      return {
        id: lead.id,
        businessName: lead.businessName,
        email,
        rubro: content.rubro,
        subject: content.subject,
        city: lead.city,
        contactado: lead.contactado,
      }
    })

    return {
      module,
      fromEmail: env.FROM_EMAIL ?? env.SMTP_USER ?? 'desarrollos@novaluptech.com',
      fromName: env.FROM_NAME,
      eligible: eligibleLeads.length,
      skippedNoEmail,
      skippedAlreadyContacted,
      byRubro,
      samples,
    }
  }

  async sendBatch(
    module: LeadModule,
    options: BatchEmailSendOptions = {},
  ): Promise<BatchEmailSendResult> {
    const { dryRun = false, limit, onlyLeadIds } = options

    let leads = (await leadRepository.findByModule({ module })).filter(isEligibleForBatchEmail)

    if (onlyLeadIds?.length) {
      const idSet = new Set(onlyLeadIds)
      leads = leads.filter((lead) => idSet.has(lead.id))
    }

    if (limit && limit > 0) {
      leads = leads.slice(0, limit)
    }

    const result: BatchEmailSendResult = {
      module,
      dryRun,
      attempted: leads.length,
      sent: 0,
      failed: 0,
      skipped: 0,
      errors: [],
      sentLeads: [],
    }

    if (leads.length === 0) {
      return result
    }

    if (!dryRun) {
      const smtpCheck = await this.emailService.verifyConnectionDetailed()
      if (!smtpCheck.ok) {
        const details = [smtpCheck.error, smtpCheck.hint].filter(Boolean).join(' — ')
        throw new Error(details || 'No se pudo conectar al servidor SMTP')
      }
    }

    for (const lead of leads) {
      const to = getLeadRecipientEmail(lead)
      if (!to) {
        result.skipped++
        continue
      }

      const { subject, html, text } = buildSoftwareFactoryEmail(lead)

      if (dryRun) {
        result.sent++
        result.sentLeads.push({
          id: lead.id,
          businessName: lead.businessName,
          email: to,
          subject,
        })
        continue
      }

      const sendResult = await this.emailService.sendEmail({ to, subject, html, text })

      if (sendResult.success) {
        await leadRepository.markContacted(lead.id, {
          contactChannel: 'email',
          contactNotes: `Email automático SF: ${subject}`,
        })
        result.sent++
        result.sentLeads.push({
          id: lead.id,
          businessName: lead.businessName,
          email: to,
          subject,
        })
        logger.info({ leadId: lead.id, to, subject }, 'Email automático enviado')
      } else {
        result.failed++
        result.errors.push({
          id: lead.id,
          businessName: lead.businessName,
          error: sendResult.error ?? 'Error desconocido',
        })
      }

      await rateLimit(Math.max(env.REQUEST_DELAY_MS, 2000))
    }

    return result
  }

  async sendTestEmail(to: string, rubro: SoftwareFactoryRubro): Promise<TestEmailSendResult> {
    const normalizedTo = to.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedTo)) {
      throw new Error('Dirección de email inválida')
    }

    const smtpCheck = await this.emailService.verifyConnectionDetailed()
    if (!smtpCheck.ok) {
      const details = [smtpCheck.error, smtpCheck.hint].filter(Boolean).join(' — ')
      throw new Error(details || 'No se pudo conectar al servidor SMTP')
    }

    const fake = FICTITIOUS_BUSINESSES[rubro]
    const { subject, html, text, rubro: resolvedRubro } = buildFictitiousTestEmail(rubro)
    const sendResult = await this.emailService.sendEmail({
      to: normalizedTo,
      subject,
      html,
      text,
    })

    if (!sendResult.success) {
      return {
        success: false,
        to: normalizedTo,
        rubro: resolvedRubro,
        businessName: fake.businessName,
        subject,
        templateRevision: EMAIL_TEMPLATE_REVISION,
        error: sendResult.error ?? 'Error desconocido',
      }
    }

    logger.info({ to: normalizedTo, rubro: resolvedRubro, subject }, 'Email de prueba enviado')

    return {
      success: true,
      to: normalizedTo,
      rubro: resolvedRubro,
      businessName: fake.businessName,
      subject,
      templateRevision: EMAIL_TEMPLATE_REVISION,
      messageId: sendResult.messageId,
    }
  }
}

export const softwareFactoryEmailOutreachService = new SoftwareFactoryEmailOutreachService()
