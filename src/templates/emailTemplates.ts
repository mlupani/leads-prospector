import type { EnrichedLead } from '../types/lead'

// ── Template base de email ─────────────────────────────────────────────────────

const emailBase = (content: string, businessName: string) => `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Contacto: ${businessName}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f9f9f9; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 40px auto; background: #fff; border-radius: 8px; padding: 40px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
    .header { font-size: 22px; font-weight: bold; color: #222; margin-bottom: 20px; }
    .body { font-size: 15px; color: #444; line-height: 1.7; }
    .footer { margin-top: 30px; font-size: 12px; color: #aaa; border-top: 1px solid #eee; padding-top: 15px; }
    a { color: #1a73e8; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">Hola, equipo de ${businessName} 👋</div>
    <div class="body">
      ${content}
    </div>
    <div class="footer">
      Este mensaje fue enviado automáticamente. Si no desea recibir más correos, puede ignorarlo.
    </div>
  </div>
</body>
</html>
`

// ── Template: propuesta de servicios digitales ─────────────────────────────────

export function buildProposalEmail(lead: EnrichedLead): {
  subject: string
  html: string
} {
  const subject = `Cómo hacer crecer ${lead.name} en redes y Google`

  const html = emailBase(
    `
    <p>
      Mi nombre es <strong>[TU NOMBRE]</strong> y me puse en contacto con ustedes porque encontré
      a <strong>${lead.name}</strong> en Google Maps y noté que hay oportunidades para mejorar su
      presencia digital.
    </p>

    <p>Trabajo con negocios como el de ustedes ayudándolos a:</p>
    <ul>
      <li>✅ Aparecer en los primeros resultados de Google (SEO local)</li>
      <li>✅ Gestionar y crecer en Instagram y Facebook</li>
      <li>✅ Recibir más consultas por WhatsApp</li>
      <li>✅ Construir una reputación online sólida</li>
    </ul>

    <p>
      ¿Tienen 10 minutos para una llamada rápida esta semana? Me encantaría contarles cómo
      podríamos trabajar juntos.
    </p>

    <p>
      Pueden responder este email o escribirme directamente a
      <a href="mailto:[TU_EMAIL]">[TU_EMAIL]</a>.
    </p>

    <p>¡Muchas gracias y espero tener noticias suyas!</p>
    <p><strong>[TU NOMBRE]</strong><br/>[TU CARGO / EMPRESA]</p>
    `,
    lead.name,
  )

  return { subject, html }
}

// ── Template: solicitud de información / consulta ─────────────────────────────

export function buildInquiryEmail(lead: EnrichedLead): {
  subject: string
  html: string
} {
  const subject = `Consulta sobre ${lead.category ?? 'sus servicios'} - ${lead.name}`

  const html = emailBase(
    `
    <p>
      Encontré a <strong>${lead.name}</strong> en Google y me gustaría obtener más información
      sobre sus servicios.
    </p>
    <p>
      ¿Podrían indicarme formas de contacto, horarios y disponibilidad?
    </p>
    <p>Muchas gracias.</p>
    <p><strong>[TU NOMBRE]</strong></p>
    `,
    lead.name,
  )

  return { subject, html }
}
