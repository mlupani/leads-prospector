import axios from 'axios'
import { buildWhatsAppMessageUrl } from '../utils/phone'
import { env } from '../config/env'
import { logger } from '../config/logger'
import type { EnrichedLead } from '../types/lead'

export interface WhatsAppMessage {
  waLink: string
  preparedMessage: string
  phoneE164: string
}

export interface WhatsAppSendResult {
  success: boolean
  mode: 'cloud_api' | 'manual'
  messageId?: string
  error?: string
}

// ── Interfaz para adaptar proveedores externos (Modo B) ───────────────────────
export interface WhatsAppProviderAdapter {
  send(phone: string, message: string): Promise<{ success: boolean; messageId?: string; error?: string }>
}

export class WhatsAppService {
  private readonly adapter: WhatsAppProviderAdapter | null

  constructor(adapter?: WhatsAppProviderAdapter) {
    // Si no se provee adapter, usar el de Cloud API si está configurado
    this.adapter = adapter ?? this.createCloudApiAdapter()
  }

  /**
   * Modo A (recomendado): Genera el link wa.me y el mensaje preparado
   * para envío semi-manual o exportación.
   */
  prepareMessage(lead: EnrichedLead, messageTemplate: string): WhatsAppMessage | null {
    if (!lead.waLink || !lead.phoneNormalized) {
      logger.warn({ leadName: lead.name }, 'Lead sin waLink o teléfono normalizado')
      return null
    }

    const message = this.renderTemplate(messageTemplate, lead)
    const waLinkWithMessage = buildWhatsAppMessageUrl(
      lead.waLink,
      lead.phone ?? lead.phoneNormalized,
      undefined,
      message,
    )

    if (!waLinkWithMessage) return null

    return {
      waLink: waLinkWithMessage,
      preparedMessage: message,
      phoneE164: lead.phoneNormalized,
    }
  }

  /**
   * Modo B (opcional): Envía el mensaje via proveedor configurado.
   * Si no hay proveedor, devuelve el modo manual.
   */
  async sendMessage(lead: EnrichedLead, message: string): Promise<WhatsAppSendResult> {
    if (!lead.phoneNormalized) {
      return { success: false, mode: 'manual', error: 'Sin teléfono normalizado' }
    }

    if (this.adapter) {
      try {
        const result = await this.adapter.send(lead.phoneNormalized, message)
        logger.info({ leadName: lead.name, phone: lead.phoneNormalized }, 'WhatsApp enviado via API')
        return { ...result, mode: 'cloud_api' }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        logger.error({ error: msg }, 'Error enviando WhatsApp via API')
        return { success: false, mode: 'cloud_api', error: msg }
      }
    }

    // Sin adapter: devolver modo manual con el link
    const prepared = this.prepareMessage(lead, message)
    logger.info(
      { leadName: lead.name, waLink: prepared?.waLink },
      'WhatsApp preparado para envío manual',
    )
    return { success: true, mode: 'manual', messageId: prepared?.waLink }
  }

  /**
   * Renderiza un template de mensaje reemplazando variables.
   */
  renderTemplate(template: string, lead: EnrichedLead): string {
    return template
      .replace(/\{\{nombre\}\}/gi, lead.name)
      .replace(/\{\{negocio\}\}/gi, lead.name)
      .replace(/\{\{direccion\}\}/gi, lead.address ?? '')
      .replace(/\{\{ciudad\}\}/gi, lead.city ?? lead.neighborhood ?? '')
      .replace(/\{\{categoria\}\}/gi, lead.category ?? 'negocio')
  }

  /**
   * Crea un adapter para WhatsApp Cloud API si está configurado.
   */
  private createCloudApiAdapter(): WhatsAppProviderAdapter | null {
    if (!env.WA_CLOUD_API_TOKEN || !env.WA_PHONE_NUMBER_ID) {
      return null
    }

    const token = env.WA_CLOUD_API_TOKEN
    const phoneNumberId = env.WA_PHONE_NUMBER_ID
    const apiVersion = env.WA_API_VERSION

    return {
      async send(phone: string, message: string) {
        try {
          const response = await axios.post(
            `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
            {
              messaging_product: 'whatsapp',
              to: phone.replace('+', ''),
              type: 'text',
              text: { body: message },
            },
            {
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
            },
          )
          return {
            success: true,
            messageId: response.data?.messages?.[0]?.id,
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          return { success: false, error: msg }
        }
      },
    }
  }
}
