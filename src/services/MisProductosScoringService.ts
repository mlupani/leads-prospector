import { logger } from '../config/logger'
import { PRIORITY_NICHES } from '../types/mis-productos-lead'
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

export class MisProductosScoringService {
  score(lead: MisProductosLead): ScoringResult {
    let score = 0
    const reasons: OpportunityReason[] = []
    const wa = lead.websiteAnalysis

    // ── Señales de ALTA oportunidad (sube score) ──────────────────────────────

    if (!lead.hasWebsite) {
      score += 30
      reasons.push('no_tiene_web')
    }

    if (!lead.hasWebsite && (lead.hasWhatsapp || lead.phone)) {
      score += 15
      reasons.push('telefono_sin_web')
    }

    if (!lead.hasWebsite && lead.hasInstagram) {
      score += 20
      reasons.push('instagram_sin_web')
    }

    if (lead.hasInstagram && !lead.hasWebsite) {
      reasons.push('solo_instagram')
    }

    if (lead.hasWhatsapp && !lead.hasWebsite) {
      score += 15
      reasons.push('vende_por_whatsapp')
    }

    // Muchas reseñas pero mala presencia digital
    if ((lead.reviewCount ?? 0) > 30 && !lead.hasWebsite) {
      score += 15
      reasons.push('muchas_resenas_mala_presencia')
    }
    if ((lead.reviewCount ?? 0) > 30 && lead.hasWebsite && wa?.hasWeakBranding) {
      score += 10
      reasons.push('muchas_resenas_mala_presencia')
    }

    // Rubro ideal
    if (this.isIdealNiche(lead.category, lead.businessName)) {
      score += 15
      reasons.push('rubro_ideal')
    }

    // Análisis del sitio web (si existe)
    if (lead.hasWebsite && wa) {
      if (wa.isLandingOnly) {
        score += 20
        reasons.push('web_muy_basica')
      }

      if (!wa.hasCatalog && !wa.hasEcommerce) {
        score += 15
        reasons.push('no_tiene_catalogo')
        reasons.push('web_sin_catalogo_visible')
      }

      if (!wa.hasEcommerce) {
        score += 10
        reasons.push('no_tiene_ecommerce')
      } else {
        // Ya tiene e-commerce: penalizar
        score -= 20
      }

      if (!wa.hasCart && wa.hasCatalog) {
        score += 10
        reasons.push('sin_carrito')
      }

      if (wa.hasWhatsAppButton && !wa.hasEcommerce) {
        score += 15
        reasons.push('whatsapp_como_canal_principal')
      }

      if (wa.hasWeakBranding) {
        score += 10
        reasons.push('branding_debil')
      }

      if (wa.seemsOutdated) {
        score += 10
        reasons.push('sitio_desactualizado')
      }
    }

    // ── Penalizaciones (baja score) ───────────────────────────────────────────

    // Sitio moderno con carrito completo
    if (wa?.hasEcommerce && wa?.hasCart && !wa?.hasWeakBranding) {
      score -= 25
    }

    // Plataforma conocida de e-commerce robusta
    const robustPlatforms = ['Shopify', 'Tienda Nube', 'WooCommerce', 'Magento', 'VTEX']
    if (wa?.detectedTechnologies?.some((t) => robustPlatforms.includes(t))) {
      if (wa.hasCart && wa.hasCatalog) {
        score -= 15
      }
    }

    // Tiene branding fuerte y todo completo
    if (wa?.hasEcommerce && wa?.hasCatalog && !wa?.hasWeakBranding && (lead.reviewCount ?? 0) > 100) {
      score -= 20
    }

    // ── Clamping ──────────────────────────────────────────────────────────────
    score = Math.max(0, Math.min(100, score))

    // ── Temperatura ───────────────────────────────────────────────────────────
    const temperature = this.getTemperature(score)

    // Deduplicar razones
    const uniqueReasons = [...new Set(reasons)] as OpportunityReason[]

    logger.debug(
      { name: lead.businessName, score, temperature, reasons: uniqueReasons },
      'Scoring calculado',
    )

    // Calcular flags derivados
    const hasEcommerce = wa?.hasEcommerce ?? false
    const hasCatalog = wa?.hasCatalog ?? false
    const brandingWeakLikely = wa?.hasWeakBranding ?? false
    const sellsViaWhatsappLikely = wa?.sellsViaWhatsappLikely ?? (lead.hasWhatsapp && !lead.hasWebsite)

    return {
      leadScore: score,
      leadTemperature: temperature,
      opportunityReason: uniqueReasons,
      hasEcommerce,
      hasCatalog,
      brandingWeakLikely,
      sellsViaWhatsappLikely,
    }
  }

  /**
   * Aplica el scoring a un lead y devuelve el lead enriquecido con scoring.
   */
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
    if (score >= 65) return 'hot'
    if (score >= 35) return 'warm'
    return 'cold'
  }

  private isIdealNiche(category?: string, name?: string): boolean {
    if (!category && !name) return false
    const text = `${category ?? ''} ${name ?? ''}`.toLowerCase()

    const nicheKeywords = [
      ...PRIORITY_NICHES,
      // Variaciones adicionales
      'boutique',
      'tienda',
      'local',
      'emprendimiento',
      'emprendedor',
      'artesanal',
      'handmade',
      'hecho a mano',
      'bazar',
      'baulera',
      'outlet',
      'showroom',
      'moda',
      'ropa',
      'indumentaria',
      'cama mesa y baño',
      'hogar',
      'deco',
      'plantas',
      'flores',
      'florería',
      'frutería',
      'verdulería',
      'herbolario',
      'farmacia natural',
      'suplementos',
      'mascotas',
      'pet shop',
    ]

    return nicheKeywords.some((niche) => text.includes(niche.toLowerCase()))
  }
}
