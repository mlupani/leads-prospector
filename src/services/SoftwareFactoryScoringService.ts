import { logger } from '../config/logger'
import type {
  MisProductosLead,
  LeadTemperature,
  OpportunityReason,
} from '../types/mis-productos-lead'

interface ScoringResult {
  leadScore: number
  leadTemperature: LeadTemperature
  opportunityReason: OpportunityReason[]
  hasEcommerce: boolean
  hasCatalog: boolean
  brandingWeakLikely: boolean
  sellsViaWhatsappLikely: boolean
}

const IDEAL_NICHES = [
  'gimnasio',
  'gym',
  'fitness',
  'crossfit',
  'pilates',
  'inmobiliaria',
  'inmobiliario',
  'propiedades',
  'real estate',
  'restaurante',
  'restaurant',
  'parrilla',
  'cafetería',
  'cafeteria',
  'bar',
  'pizzería',
  'pizzeria',
  'hotel',
  'hostel',
  'hospedaje',
  'apart hotel',
  'apart-hotel',
  'alojamiento',
  'complejo',
  'resort',
  'posada',
  'clínica',
  'clinica',
  'consultorio',
  'estudio jurídico',
  'abogado',
  'contador',
  'estudio contable',
  'agencia de viajes',
  'automotor',
  'concesionaria',
  'concesionario',
  'concesionario de autos',
  'agencia automotriz',
  'venta de autos',
  'venta de vehiculos',
  'venta de vehículos',
  'alquiler de autos',
  'alquiler de vehiculos',
  'alquiler de vehículos',
  'renta de autos',
  'rent a car',
  'rentadora',
  'alquiler de flota',
  'flota corporativa',
  'empresa de seguridad',
  'seguridad privada',
  'vigilancia privada',
  'servicio de vigilancia',
  'custodia y seguridad',
  'monitoreo de alarmas',
  'empresa de logistica',
  'logistica y distribucion',
  'logística y distribución',
  'distribuidora',
  'transporte de carga',
  'empresa de transporte',
  'centro de distribucion',
  'centro de distribución',
  'deposito logistico',
  'depósito logístico',
  'taller mecánico',
  'taller mecanico',
  'veterinaria',
  'peluquería',
  'peluqueria',
  'estetica',
  'estética',
  'centro de estetica',
  'centro estetico',
  'cosmetologia',
  'cosmetología',
  'belleza',
  'administrador de consorcios',
  'administrador de propiedades',
  'administracion de consorcios',
  'administración de consorcios',
  'administracion de edificios',
  'administración de edificios',
  'consorcio',
  'depilacion',
  'depilación',
  'spa',
  'escuela',
  'instituto',
  'academia',
  'franquicia',
  'cadena',
]

export class SoftwareFactoryScoringService {
  score(lead: MisProductosLead): ScoringResult {
    let score = 0
    const reasons: OpportunityReason[] = []
    const wa = lead.websiteAnalysis

    if (!lead.hasWebsite) {
      score += 35
      reasons.push('no_tiene_web')
    }

    if (!lead.hasWebsite && (lead.hasWhatsapp || lead.phone)) {
      score += 15
      reasons.push('telefono_sin_web')
    }

    if (!lead.hasWebsite && lead.hasInstagram) {
      score += 15
      reasons.push('instagram_sin_web')
    }

    if (lead.hasWhatsapp && !lead.hasWebsite) {
      score += 10
      reasons.push('vende_por_whatsapp')
    }

    if ((lead.reviewCount ?? 0) > 20 && !lead.hasWebsite) {
      score += 15
      reasons.push('muchas_resenas_mala_presencia')
    }

    if (this.isIdealNiche(lead.category, lead.businessName, lead.sourceQuery)) {
      score += 20
      reasons.push('rubro_ideal')
    }

    if (lead.hasWebsite && wa) {
      if (wa.isLandingOnly) {
        score += 20
        reasons.push('web_muy_basica')
      }

      if (wa.seemsOutdated) {
        score += 15
        reasons.push('sitio_desactualizado')
      }

      if (wa.hasWeakBranding) {
        score += 12
        reasons.push('branding_debil')
      }

      if (!wa.hasCatalog && !wa.hasEcommerce) {
        score += 10
        reasons.push('no_tiene_catalogo')
      }

      if (wa.hasWhatsAppButton && !wa.hasEcommerce) {
        score += 8
        reasons.push('whatsapp_como_canal_principal')
      }

      if (wa.hasEcommerce && wa.hasCart && !wa.hasWeakBranding) {
        score -= 20
      }

      const robustPlatforms = ['Shopify', 'Tienda Nube', 'WooCommerce', 'Magento', 'VTEX', 'WordPress']
      if (wa.detectedTechnologies?.some((t) => robustPlatforms.includes(t)) && wa.hasCart) {
        score -= 10
      }
    }

    score = Math.max(0, Math.min(100, score))
    const temperature = this.getTemperature(score)
    const uniqueReasons = [...new Set(reasons)] as OpportunityReason[]

    logger.debug(
      { name: lead.businessName, score, temperature, reasons: uniqueReasons },
      'Software Factory scoring calculado',
    )

    return {
      leadScore: score,
      leadTemperature: temperature,
      opportunityReason: uniqueReasons,
      hasEcommerce: wa?.hasEcommerce ?? false,
      hasCatalog: wa?.hasCatalog ?? false,
      brandingWeakLikely: wa?.hasWeakBranding ?? false,
      sellsViaWhatsappLikely: wa?.sellsViaWhatsappLikely ?? (lead.hasWhatsapp && !lead.hasWebsite),
    }
  }

  applyToLead(lead: MisProductosLead): MisProductosLead {
    const result = this.score(lead)
    return {
      ...lead,
      leadScore: result.leadScore,
      leadTemperature: result.leadTemperature,
      opportunityReason: result.opportunityReason,
      hasEcommerce: result.hasEcommerce,
      hasCatalog: result.hasCatalog,
      brandingWeakLikely: result.brandingWeakLikely,
      sellsViaWhatsappLikely: result.sellsViaWhatsappLikely,
    }
  }

  private getTemperature(score: number): LeadTemperature {
    if (score >= 60) return 'hot'
    if (score >= 30) return 'warm'
    return 'cold'
  }

  private isIdealNiche(category?: string, name?: string, sourceQuery?: string): boolean {
    const text = `${category ?? ''} ${name ?? ''} ${sourceQuery ?? ''}`.toLowerCase()
    return IDEAL_NICHES.some((niche) => text.includes(niche.toLowerCase()))
  }
}
