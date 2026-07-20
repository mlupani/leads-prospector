import type { EnrichedLead } from '../types/lead'

// ── Templates de mensajes para WhatsApp ───────────────────────────────────────
// Las variables {{nombre}}, {{ciudad}}, etc. son reemplazadas por WhatsAppService.renderTemplate()

export const WA_TEMPLATES = {
  /**
   * Propuesta de página web para parrillas/restaurantes.
   * Incluye ejemplo real, precio y entregable (QR).
   */
  proposal: `Hola! Como estan?
Vi su parrilla en Google y queria acercarles una propuesta rapida.

Soy un desarrollador web de la zona me ubico en Gerli, Avellaneda y estoy ofreciendo una pagina web lista para parrillas/restaurantes, donde pueden mostrar:

- menu digital
- ubicacion
- fotos
- contacto directo por WhatsApp
- horarios

Para que vean como queda, les dejo un ejemplo real que ya tengo armado de una parrilla de lanus:
https://www.parrillaelresero.com/

La idea es que puedan imaginarla con su logo, sus datos, su menu y sus fotos, sin tener que hacerla desde cero.

Por solo $200.000 ya la tendrian funcionando online en menos de 24 hs.

Ademas, les entrego un QR personalizado para que puedan imprimirlo y usarlo en el local, asi sus clientes pueden ver el menu digital desde cualquier celular.

Si quieren, les muestro sin compromiso como quedaria para su parrilla.`,

  /**
   * Mensaje corto de consulta. Ideal para primer contacto.
   */
  shortInquiry: `Hola {{nombre}}! Vi su negocio en Google Maps y quería hacerles una consulta.
¿Me podrían dar info sobre sus servicios? Gracias 🙏`,

  /**
   * Follow-up si no hubo respuesta.
   */
  followUp: `Hola {{nombre}}! Te escribí hace unos días con una propuesta para {{negocio}}.

¿Pudieron ver mi mensaje? Me gustaría saber si les interesa lo que comenté.

Quedo a disposición. Saludos! 😊`,
} as const

export type WaTemplateName = keyof typeof WA_TEMPLATES

/**
 * Construye el mensaje de WhatsApp para un lead dado.
 */
export function buildWhatsAppMessage(
  lead: EnrichedLead,
  templateName: WaTemplateName = 'proposal',
): string {
  const template = WA_TEMPLATES[templateName]
  return template
    .replace(/\{\{nombre\}\}/gi, lead.name)
    .replace(/\{\{negocio\}\}/gi, lead.name)
    .replace(/\{\{ciudad\}\}/gi, lead.city ?? lead.neighborhood ?? '')
    .replace(/\{\{categoria\}\}/gi, lead.category ?? 'negocio')
}
