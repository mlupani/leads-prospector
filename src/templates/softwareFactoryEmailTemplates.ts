import type { ProspectLead } from '../types/prospect-lead'
import { primaryLeadEmail } from '../utils/emailContacts'

export type SoftwareFactoryRubro = 'gimnasio' | 'inmobiliaria' | 'restaurante' | 'hotel' | 'estetica' | 'admin_propiedades' | 'concesionaria' | 'alquiler_autos' | 'seguridad' | 'logistica' | 'default'

export interface SoftwareFactoryEmailContent {
  rubro: SoftwareFactoryRubro
  subject: string
  html: string
  text: string
}

const SENDER_NAME = 'Equipo de Desarrollos'
const SENDER_COMPANY = 'NovaLup Tech'
const SENDER_EMAIL = 'desarrollos@novaluptech.com'
const WEBSITE_URL = 'https://novaluptech.com/'
const SCHEDULE_URL = 'https://novaluptech.com/agendar'

/** Incrementar cuando cambien los templates (útil para verificar que el servidor cargó la versión nueva). */
export const EMAIL_TEMPLATE_REVISION = 11

const BRAND_RED = '#dc2626'
const BRAND_RED_DARK = '#b91c1c'
const BRAND_RED_LIGHT = '#fef2f2'

function meetingInviteText(): string {
  return `¿Les interesa una charla breve sin compromiso? También pueden agendar una reunión directamente aquí: ${SCHEDULE_URL}`
}

function meetingInviteHtml(): string {
  return `
    <p>
      ¿Les interesa una charla breve sin compromiso? También pueden
      <strong>agendar una reunión directamente</strong> en nuestro calendario:
    </p>
    <p>
      <a class="cta" href="${SCHEDULE_URL}" target="_blank" rel="noopener noreferrer">Agendar reunión</a>
    </p>
  `
}

function signatureText(): string {
  return `Saludos,
${SENDER_NAME}
${SENDER_COMPANY}
${SENDER_EMAIL}
${WEBSITE_URL}`
}

function signatureHtml(): string {
  return `
    <p>
      Saludos,<br/>
      <strong>${SENDER_NAME}</strong><br/>
      ${SENDER_COMPANY}<br/>
      <a href="mailto:${SENDER_EMAIL}">${SENDER_EMAIL}</a><br/>
      <a href="${WEBSITE_URL}" target="_blank" rel="noopener noreferrer">${WEBSITE_URL}</a>
    </p>
  `
}

function emailShell(businessName: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Contacto: ${businessName}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f4f6f8; margin: 0; padding: 0; }
    .container { max-width: 600px; margin: 32px auto; background: #fff; border-radius: 10px; padding: 36px; box-shadow: 0 2px 12px rgba(0,0,0,0.06); }
    .header { font-size: 20px; font-weight: bold; color: #1a1a2e; margin-bottom: 18px; }
    .body { font-size: 15px; color: #444; line-height: 1.75; }
    .highlight { background: ${BRAND_RED_LIGHT}; border-left: 4px solid ${BRAND_RED}; padding: 14px 16px; margin: 20px 0; border-radius: 0 8px 8px 0; }
    .cta { display: inline-block; margin-top: 8px; padding: 12px 22px; background: ${BRAND_RED}; color: #fff !important; text-decoration: none; border-radius: 6px; font-weight: bold; }
    .cta:hover { background: ${BRAND_RED_DARK}; }
    a { color: ${BRAND_RED}; }
    .footer { margin-top: 28px; font-size: 12px; color: #999; border-top: 1px solid #eee; padding-top: 14px; }
    ul { padding-left: 20px; }
    li { margin-bottom: 6px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">Hola, equipo de ${businessName} 👋</div>
    <div class="body">${bodyHtml}</div>
    <div class="footer">
      ${SENDER_COMPANY} · ${SENDER_EMAIL} · <a href="${WEBSITE_URL}" style="color:${BRAND_RED};">novaluptech.com</a><br/>
      Si no desean recibir más correos, pueden responder indicándolo y los removemos de nuestra lista.
    </div>
  </div>
</body>
</html>`
}

export function resolveSoftwareFactoryRubro(
  category?: string | null,
  searchCategory?: string | null,
): SoftwareFactoryRubro {
  const raw = `${category ?? ''} ${searchCategory ?? ''}`.toLowerCase()

  if (/gimnasio|gym|fitness|crossfit|entrenamiento/.test(raw)) return 'gimnasio'
  if (/administrador(a)?\s+de\s+(propiedad|consorcio)|administraci[oó]n\s+de\s+(consorcio|edificio|propiedad)|administraci[oó]n\s+inmobiliaria/.test(raw)) {
    return 'admin_propiedades'
  }
  if (/alquiler de (auto|veh[ií]culo|flota)|renta de (auto|veh[ií]culo|flota)|rent[\s-]?a[\s-]?car|rentadora|flota corporativa|alquiler automotor/.test(raw)) {
    return 'alquiler_autos'
  }
  if (/concesionari|concesionario|agencia automot|venta de (auto|veh[ií]culo)|automotriz|concesionario oficial/.test(raw)) {
    return 'concesionaria'
  }
  if (/inmobiliar|corredor|real estate|venta de propiedad/.test(raw)) return 'inmobiliaria'
  if (/restaur|parrilla|gastronom|bar |cafeter|pizzer/.test(raw)) return 'restaurante'
  if (/hotel|hospedaje|hostel|apart[\s-]?hotel|alojamiento|complejo tur|resort|posada|departamento temporal/.test(raw)) {
    return 'hotel'
  }
  if (/est[eé]tic|centro de belleza|sal[oó]n de belleza|cosmetolog|depilaci|tratamiento facial|spa(?!a)|belleza/.test(raw)) {
    return 'estetica'
  }
  if (/empresa de seguridad|seguridad privada|vigilancia privada|servicio de vigilancia|custodia y seguridad|monitoreo de alarmas|empresa de vigilancia/.test(raw)) {
    return 'seguridad'
  }
  if (/log[ií]stica|distribuci[oó]n|distribuidor(a)?|empresa de transporte|transporte de carga|centro de distribuci[oó]n|dep[oó]sito log[ií]stico|courier corporativo|operador log[ií]stico/.test(raw)) {
    return 'logistica'
  }

  return 'default'
}

interface TemplateVars {
  businessName: string
  city?: string
}

function buildGimnasioTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `¿Y si sus socios reservaran clases desde el celular? — Idea para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Vi su gimnasio${cityPart} en Google Maps y me llamó la atención el potencial que tienen para digitalizar la experiencia de sus socios.

En NovaLup Tech desarrollamos software a medida para gimnasios y centros de entrenamiento. Algunas ideas concretas que suelen generar impacto rápido:

- Sistema de reservas de clases y turnos online (sin llamadas ni mensajes perdidos)
- Control de socios, vencimientos y pagos en un solo panel
- App o web para que el alumno vea horarios, rutinas y novedades
- Bot de inteligencia artificial que responde consultas sobre planes, horarios y clases las 24 hs
- Automatización de recordatorios por WhatsApp o email

La idea no es venderles "una web más", sino un sistema que les ahorre tiempo al equipo y les ayude a retener más socios.

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Vi su gimnasio<strong>${cityPart}</strong> en Google Maps y me llamó la atención el potencial
      que tienen para <strong>digitalizar la experiencia de sus socios</strong>.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li>Sistema de <strong>reservas de clases y turnos</strong> online</li>
        <li>Panel de <strong>socios, vencimientos y pagos</strong></li>
        <li>App o web para horarios, rutinas y novedades</li>
        <li><strong>Bot de inteligencia artificial</strong> que responde consultas sobre planes, horarios y clases las 24 hs</li>
        <li>Recordatorios automáticos por WhatsApp o email</li>
      </ul>
    </div>
    <p>
      La idea no es venderles "una web más", sino un sistema que les <strong>ahorre tiempo</strong>
      al equipo y les ayude a <strong>retener más socios</strong>.
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildInmobiliariaTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `Más consultas de propiedades sin perder ningún lead — ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su inmobiliaria${cityPart} en Google y pensé en una oportunidad concreta: muchas inmobiliarias pierden consultas porque los leads llegan dispersos (WhatsApp, Instagram, portales, email) y no quedan registrados.

Desde NovaLup Tech ayudamos a inmobiliarias con desarrollo de software a medida:

- CRM para centralizar consultas y seguimiento de clientes
- Publicación y sincronización de propiedades en web propia
- Formularios inteligentes que capturan leads desde Google e Instagram
- Bot de inteligencia artificial que califica consultas, responde sobre propiedades y agenda visitas
- Panel para el equipo con alertas de seguimiento y estadísticas

El objetivo es simple: que cada consulta quede registrada y tenga seguimiento, sin depender de planillas o chats sueltos.

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su inmobiliaria<strong>${cityPart}</strong> en Google y pensé en una oportunidad concreta:
      muchas inmobiliarias <strong>pierden consultas</strong> porque los leads llegan dispersos
      (WhatsApp, Instagram, portales, email).
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li><strong>CRM</strong> para centralizar consultas y seguimiento</li>
        <li>Web propia con <strong>publicación de propiedades</strong></li>
        <li>Formularios que capturan leads desde Google e Instagram</li>
        <li><strong>Bot de inteligencia artificial</strong> que califica consultas, responde sobre propiedades y agenda visitas</li>
        <li>Panel con alertas de seguimiento y estadísticas</li>
      </ul>
    </div>
    <p>
      El objetivo es simple: que <strong>cada consulta quede registrada</strong> y tenga seguimiento,
      sin depender de planillas o chats sueltos.
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildRestauranteTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `Menos llamadas, más reservas: propuesta digital para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Vi su restaurante${cityPart} en Google Maps y me pareció una buena oportunidad para contarles cómo otros locales están reduciendo llamadas y aumentando reservas con herramientas digitales simples.

En NovaLup Tech desarrollamos soluciones a medida para restaurantes y gastronomía:

- Menú digital actualizable (sin reimprimir PDFs)
- Sistema de reservas online con confirmación automática
- Bot de inteligencia artificial que toma reservas, responde sobre el menú y horarios las 24 hs
- Botón de pedido o contacto directo por WhatsApp integrado
- Web optimizada para aparecer mejor en Google

No se trata de algo genérico: adaptamos el sistema al flujo real del local (salón, delivery, eventos, etc.).

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Vi su restaurante<strong>${cityPart}</strong> en Google Maps y me pareció una buena oportunidad
      para contarles cómo otros locales están <strong>reduciendo llamadas y aumentando reservas</strong>
      con herramientas digitales simples.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li><strong>Menú digital</strong> actualizable al instante</li>
        <li><strong>Reservas online</strong> con confirmación automática</li>
        <li><strong>Bot de inteligencia artificial</strong> que toma reservas, responde sobre el menú y horarios las 24 hs</li>
        <li>Contacto y pedidos por <strong>WhatsApp integrado</strong></li>
        <li>Web optimizada para <strong>Google</strong></li>
      </ul>
    </div>
    <p>
      No se trata de algo genérico: adaptamos el sistema al flujo real del local
      (salón, delivery, eventos, etc.).
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildHotelTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `¿Reservas y consultas en piloto automático? — Idea para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su establecimiento${cityPart} en Google Maps y pensé en una oportunidad concreta para hoteles, complejos y apart: muchos dueños y gerentes pierden reservas y tiempo porque las consultas llegan dispersas (WhatsApp, Instagram, Booking, email, teléfono) y no hay un sistema unificado.

En NovaLup Tech desarrollamos software a medida para hospedaje:

- Motor de reservas propio y panel de gestión (PMS)
- Bot de inteligencia artificial que responde disponibilidad, tarifas, servicios y políticas las 24 hs
- Automatización de confirmaciones, recordatorios y check-in digital
- Integración con canales de venta y centralización de consultas
- Panel multi-sucursal para cadenas o complejos con varias unidades

No vendemos plantillas: adaptamos el sistema al flujo real del hotel, apart o complejo (temporada alta, eventos, corporativo, etc.).

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su establecimiento<strong>${cityPart}</strong> en Google Maps y pensé en una oportunidad concreta
      para <strong>hoteles, complejos y apart</strong>: muchos dueños pierden reservas porque las consultas
      llegan dispersas (WhatsApp, Instagram, portales, email, teléfono) sin un sistema unificado.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li><strong>Motor de reservas</strong> propio y panel de gestión (PMS)</li>
        <li><strong>Bot de inteligencia artificial</strong> que responde disponibilidad, tarifas y servicios las 24 hs</li>
        <li><strong>Automatización</strong> de confirmaciones, recordatorios y check-in digital</li>
        <li>Centralización de consultas e integración con <strong>canales de venta</strong></li>
        <li>Panel <strong>multi-sucursal</strong> para cadenas o complejos con varias unidades</li>
      </ul>
    </div>
    <p>
      No vendemos plantillas: adaptamos el sistema al flujo real del hotel, apart o complejo
      (temporada alta, eventos, corporativo, etc.).
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildEsteticaTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `¿Turnos, membresías y pagos en un solo sistema? — Idea para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su centro de estética${cityPart} en Google Maps y pensé en una oportunidad concreta: muchos centros pierden tiempo y clientes porque los turnos, las membresías y los pagos se manejan con planillas, WhatsApp y cuadernos — sin un seguimiento claro de cada cliente.

En NovaLup Tech desarrollamos software a medida para centros de estética y belleza:

- Sistema de turnos online con confirmación y recordatorios automáticos
- Gestión de membresías, packs y sesiones con saldo actualizado
- Cobros, pagos y comprobantes integrados al flujo del centro
- Seguimiento de clientes: historial de tratamientos, notas y próximas visitas
- Bot de inteligencia artificial que responde consultas, precios y disponibilidad las 24 hs

No vendemos plantillas: adaptamos el sistema al flujo real del centro (cabinas, profesionales, promociones, etc.).

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su centro de estética<strong>${cityPart}</strong> en Google Maps y pensé en una oportunidad concreta:
      muchos centros pierden tiempo porque <strong>turnos, membresías y pagos</strong> se manejan con planillas
      y WhatsApp sin un seguimiento claro de cada cliente.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li><strong>Turnos online</strong> con confirmación y recordatorios automáticos</li>
        <li>Gestión de <strong>membresías, packs y sesiones</strong></li>
        <li><strong>Cobros y pagos</strong> integrados al flujo del centro</li>
        <li><strong>Seguimiento de clientes</strong>: historial, notas y próximas visitas</li>
        <li><strong>Bot de inteligencia artificial</strong> que responde consultas y disponibilidad las 24 hs</li>
      </ul>
    </div>
    <p>
      No vendemos plantillas: adaptamos el sistema al flujo real del centro
      (cabinas, profesionales, promociones, etc.).
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildAdminPropiedadesTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `¿Expensas, reclamos y pagos en un solo sistema? — Idea para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su administración${cityPart} en Google Maps y pensé en una oportunidad concreta: muchos estudios de administración de propiedades y consorcios pierden tiempo porque las consultas de propietarios, los reclamos, las expensas y los pagos se manejan con planillas, mails y WhatsApp sin un seguimiento claro.

En NovaLup Tech desarrollamos software a medida para administradores de propiedades:

- Portal para propietarios e inquilinos (expensas, pagos, documentación)
- Gestión de reclamos y mantenimiento con seguimiento por estado
- Cobranza, recordatorios de pago y conciliación automatizada
- Panel de edificios y unidades con historial centralizado
- Bot de inteligencia artificial que responde consultas frecuentes las 24 hs

No vendemos plantillas: adaptamos el sistema al flujo real del estudio (cantidad de edificios, liquidación de expensas, proveedores, etc.).

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su administración<strong>${cityPart}</strong> en Google Maps y pensé en una oportunidad concreta:
      muchos estudios pierden tiempo porque <strong>expensas, reclamos y pagos</strong> se manejan con planillas
      y WhatsApp sin un seguimiento claro.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li><strong>Portal</strong> para propietarios e inquilinos (expensas, pagos, documentación)</li>
        <li>Gestión de <strong>reclamos y mantenimiento</strong> con seguimiento por estado</li>
        <li><strong>Cobranza y recordatorios</strong> de pago automatizados</li>
        <li>Panel de <strong>edificios y unidades</strong> con historial centralizado</li>
        <li><strong>Bot de inteligencia artificial</strong> que responde consultas frecuentes las 24 hs</li>
      </ul>
    </div>
    <p>
      No vendemos plantillas: adaptamos el sistema al flujo real del estudio
      (cantidad de edificios, liquidación de expensas, proveedores, etc.).
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildConcesionariaTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `¿Leads, seguimiento y postventa en un solo sistema? — Idea para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su concesionaria${cityPart} en Google Maps y pensé en una oportunidad concreta: muchas agencias automotrices pierden ventas porque las consultas llegan por WhatsApp, Instagram y portales sin un seguimiento claro, y la documentación y la postventa quedan repartidas entre planillas y chats.

En NovaLup Tech desarrollamos software a medida para concesionarias:

- CRM para centralizar leads, test drives y seguimiento por vendedor
- Gestión de stock, cotizaciones y estados de cada operación
- Documentación digital (DNI, formularios, transferencias, entregas)
- Módulo de postventa: service, garantías y recordatorios automatizados
- Bot de inteligencia artificial que responde consultas sobre modelos, precios y financiación las 24 hs

No vendemos plantillas: adaptamos el sistema al flujo real de la concesionaria (marcas, usados, planes de ahorro, taller, etc.).

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su concesionaria<strong>${cityPart}</strong> en Google Maps y pensé en una oportunidad concreta:
      muchas agencias pierden ventas porque <strong>leads, documentación y postventa</strong> se manejan con planillas
      y WhatsApp sin un seguimiento claro.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li><strong>CRM</strong> para leads, test drives y seguimiento por vendedor</li>
        <li>Gestión de <strong>stock, cotizaciones</strong> y estados de cada operación</li>
        <li><strong>Documentación digital</strong> (formularios, transferencias, entregas)</li>
        <li>Módulo de <strong>postventa</strong>: service, garantías y recordatorios</li>
        <li><strong>Bot de inteligencia artificial</strong> que responde consultas sobre modelos, precios y financiación las 24 hs</li>
      </ul>
    </div>
    <p>
      No vendemos plantillas: adaptamos el sistema al flujo real de la concesionaria
      (marcas, usados, planes de ahorro, taller, etc.).
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildAlquilerAutosTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `¿Reservas, flota y contratos en un solo sistema? — Idea para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su empresa de alquiler${cityPart} en Google Maps y pensé en una oportunidad concreta: muchas rentadoras y flotas pierden tiempo porque las reservas, la disponibilidad de vehículos, los contratos y las devoluciones se manejan con planillas, WhatsApp y llamadas sin un control centralizado.

En NovaLup Tech desarrollamos software a medida para alquiler de autos y flotas:

- Reservas online con disponibilidad en tiempo real
- Panel de gestión de flota (estado, kilometraje, mantenimiento, rotación)
- Contratos y documentación digital (DNI, licencia, seguros, entrega/devolución)
- Facturación, cobranza y recordatorios automatizados
- Módulo para clientes corporativos con flotas asignadas
- Bot de inteligencia artificial que responde consultas sobre tarifas, modelos y disponibilidad las 24 hs

No vendemos plantillas: adaptamos el sistema al flujo real del negocio (particular, corporativo, largo plazo, sucursales, etc.).

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su empresa de alquiler<strong>${cityPart}</strong> en Google Maps y pensé en una oportunidad concreta:
      muchas rentadoras pierden tiempo porque <strong>reservas, flota y contratos</strong> se manejan con planillas
      y WhatsApp sin un control centralizado.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li><strong>Reservas online</strong> con disponibilidad en tiempo real</li>
        <li>Panel de <strong>gestión de flota</strong> (estado, kilometraje, mantenimiento)</li>
        <li><strong>Contratos y documentación</strong> digital (entrega/devolución)</li>
        <li><strong>Facturación y cobranza</strong> con recordatorios automatizados</li>
        <li>Módulo para <strong>clientes corporativos</strong> con flotas asignadas</li>
        <li><strong>Bot de inteligencia artificial</strong> que responde consultas sobre tarifas, modelos y disponibilidad las 24 hs</li>
      </ul>
    </div>
    <p>
      No vendemos plantillas: adaptamos el sistema al flujo real del negocio
      (particular, corporativo, largo plazo, sucursales, etc.).
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildSeguridadTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `¿Clientes, guardias y rondas en un solo sistema? — Idea para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su empresa de seguridad${cityPart} en Google Maps y pensé en una oportunidad concreta: muchas compañías de vigilancia y custodia pierden tiempo porque los contratos, la asignación de personal, las rondas y los reportes de incidentes se manejan con planillas, WhatsApp y llamadas sin un seguimiento centralizado.

En NovaLup Tech desarrollamos software a medida para empresas de seguridad:

- CRM de clientes, contratos y cotizaciones
- Gestión de personal: turnos, guardias, objetivos y cobertura
- Control de rondas, checkpoints y reportes en tiempo real
- Portal para clientes con incidentes, novedades y documentación
- Facturación, cobranza y recordatorios automatizados
- Bot de inteligencia artificial que responde consultas y deriva leads las 24 hs

No vendemos plantillas: adaptamos el sistema al flujo real de la empresa (vigilancia, custodia, monitoreo, eventos, etc.).

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su empresa de seguridad<strong>${cityPart}</strong> en Google Maps y pensé en una oportunidad concreta:
      muchas compañías pierden tiempo porque <strong>contratos, personal y rondas</strong> se manejan con planillas
      y WhatsApp sin un seguimiento centralizado.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li><strong>CRM</strong> de clientes, contratos y cotizaciones</li>
        <li>Gestión de <strong>personal y turnos</strong> (guardias, objetivos, cobertura)</li>
        <li>Control de <strong>rondas y reportes</strong> en tiempo real</li>
        <li><strong>Portal para clientes</strong> con incidentes y documentación</li>
        <li><strong>Facturación y cobranza</strong> automatizadas</li>
        <li><strong>Bot de inteligencia artificial</strong> que responde consultas y deriva leads las 24 hs</li>
      </ul>
    </div>
    <p>
      No vendemos plantillas: adaptamos el sistema al flujo real de la empresa
      (vigilancia, custodia, monitoreo, eventos, etc.).
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildLogisticaTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `¿Envíos, rutas y entregas en un solo sistema? — Idea para ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su empresa de logística${cityPart} en Google Maps y pensé en una oportunidad concreta: muchas compañías de distribución pierden tiempo porque los pedidos, la planificación de rutas, el seguimiento de entregas y la documentación se manejan con planillas, WhatsApp y llamadas sin visibilidad en tiempo real.

En NovaLup Tech desarrollamos software a medida para logística y distribución:

- Gestión de pedidos, envíos y estados de entrega en tiempo real
- Planificación y optimización de rutas con asignación de choferes
- Control de flota, kilometraje y mantenimiento
- Almacén e inventario con picking y despacho
- Portal para clientes con tracking y comprobantes de entrega (POD)
- Bot de inteligencia artificial que responde consultas de estado y cotizaciones las 24 hs

No vendemos plantillas: adaptamos el sistema al flujo real del negocio (última milla, distribución mayorista, cross-docking, etc.).

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su empresa de logística<strong>${cityPart}</strong> en Google Maps y pensé en una oportunidad concreta:
      muchas compañías pierden tiempo porque <strong>pedidos, rutas y entregas</strong> se manejan con planillas
      y WhatsApp sin visibilidad en tiempo real.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li>Gestión de <strong>pedidos y envíos</strong> con estados en tiempo real</li>
        <li><strong>Planificación de rutas</strong> y asignación de choferes</li>
        <li>Control de <strong>flota y mantenimiento</strong></li>
        <li><strong>Almacén e inventario</strong> con picking y despacho</li>
        <li><strong>Portal para clientes</strong> con tracking y comprobantes de entrega</li>
        <li><strong>Bot de inteligencia artificial</strong> que responde consultas de estado y cotizaciones las 24 hs</li>
      </ul>
    </div>
    <p>
      No vendemos plantillas: adaptamos el sistema al flujo real del negocio
      (última milla, distribución mayorista, cross-docking, etc.).
    </p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

function buildDefaultTemplate(vars: TemplateVars): Omit<SoftwareFactoryEmailContent, 'rubro'> {
  const cityPart = vars.city ? ` en ${vars.city}` : ''
  const subject = `Idea de software a medida para digitalizar ${vars.businessName}`

  const text = `Hola, equipo de ${vars.businessName},

Encontré su negocio${cityPart} en Google Maps y quería acercarles una propuesta desde NovaLup Tech.

Desarrollamos software a medida para PyMEs:

- Sistemas de gestión y reservas
- Catálogos y tiendas online
- Bot de inteligencia artificial para atender consultas frecuentes y derivar leads las 24 hs
- Automatización de procesos repetitivos
- Presencia digital profesional

Cada proyecto se adapta al rubro y al flujo real del negocio — no vendemos plantillas genéricas.

${meetingInviteText()}

${signatureText()}`

  const html = emailShell(vars.businessName, `
    <p>
      Encontré su negocio<strong>${cityPart}</strong> en Google Maps y quería acercarles
      una propuesta desde <strong>${SENDER_COMPANY}</strong>.
    </p>
    <div class="highlight">
      <strong>¿Qué podríamos construir juntos?</strong>
      <ul>
        <li>Sistemas de <strong>gestión</strong> y reservas</li>
        <li><strong>Catálogos</strong> y tiendas online</li>
        <li><strong>Bot de inteligencia artificial</strong> para atender consultas frecuentes y derivar leads las 24 hs</li>
        <li><strong>Automatización</strong> de procesos repetitivos</li>
        <li>Presencia digital profesional</li>
      </ul>
    </div>
    <p>Cada proyecto se adapta al rubro — no vendemos plantillas genéricas.</p>
    ${meetingInviteHtml()}
    ${signatureHtml()}
  `)

  return { subject, html, text }
}

export function buildSoftwareFactoryEmail(
  lead: Pick<ProspectLead, 'businessName' | 'category' | 'searchCategory' | 'city'>,
): SoftwareFactoryEmailContent {
  const rubro = resolveSoftwareFactoryRubro(lead.category, lead.searchCategory)
  const vars: TemplateVars = {
    businessName: lead.businessName,
    city: lead.city,
  }

  const builders: Record<SoftwareFactoryRubro, (v: TemplateVars) => Omit<SoftwareFactoryEmailContent, 'rubro'>> = {
    gimnasio: buildGimnasioTemplate,
    inmobiliaria: buildInmobiliariaTemplate,
    restaurante: buildRestauranteTemplate,
    hotel: buildHotelTemplate,
    estetica: buildEsteticaTemplate,
    admin_propiedades: buildAdminPropiedadesTemplate,
    concesionaria: buildConcesionariaTemplate,
    alquiler_autos: buildAlquilerAutosTemplate,
    seguridad: buildSeguridadTemplate,
    logistica: buildLogisticaTemplate,
    default: buildDefaultTemplate,
  }

  const built = builders[rubro](vars)
  return { rubro, ...built }
}

export function getSoftwareFactoryTemplateCatalog(): SoftwareFactoryEmailContent[] {
  const sample = { businessName: '[Nombre del negocio]', city: '[Ciudad]' }
  return (['gimnasio', 'inmobiliaria', 'restaurante', 'hotel', 'estetica', 'admin_propiedades', 'concesionaria', 'alquiler_autos', 'seguridad', 'logistica', 'default'] as SoftwareFactoryRubro[]).map((rubro) => {
    const lead = {
      businessName: sample.businessName,
      city: sample.city,
      category: rubro === 'default' ? 'otro' : rubro,
      searchCategory: rubro === 'default' ? 'otro' : rubro,
    }
    return buildSoftwareFactoryEmail(lead)
  })
}

export function getLeadRecipientEmail(lead: ProspectLead): string | undefined {
  return primaryLeadEmail(lead)
}

export const FICTITIOUS_BUSINESSES: Record<
  SoftwareFactoryRubro,
  { businessName: string; city: string; category: string }
> = {
  gimnasio: {
    businessName: 'Gimnasio FitZone',
    city: 'Lanús',
    category: 'gimnasio',
  },
  inmobiliaria: {
    businessName: 'Inmobiliaria Sur Propiedades',
    city: 'Avellaneda',
    category: 'inmobiliaria',
  },
  restaurante: {
    businessName: 'Restaurante La Parrilla del Puerto',
    city: 'Quilmes',
    category: 'restaurante',
  },
  hotel: {
    businessName: 'Hotel Vista del Puerto',
    city: 'San Isidro',
    category: 'hotel',
  },
  estetica: {
    businessName: 'Centro Estético Bella Piel',
    city: 'Palermo',
    category: 'centro de estetica',
  },
  admin_propiedades: {
    businessName: 'Administración Rivadavia Consorcios',
    city: 'Belgrano',
    category: 'administrador de consorcios',
  },
  concesionaria: {
    businessName: 'Concesionaria AutoPremium',
    city: 'Avellaneda',
    category: 'concesionaria',
  },
  alquiler_autos: {
    businessName: 'RentAuto Flotas',
    city: 'Lanús',
    category: 'alquiler de autos',
  },
  seguridad: {
    businessName: 'Seguridad ProGuard',
    city: 'Caballito',
    category: 'empresa de seguridad',
  },
  logistica: {
    businessName: 'Logística Ruta Sur',
    city: 'Avellaneda',
    category: 'logistica y distribucion',
  },
  default: {
    businessName: 'Comercio Ejemplo S.R.L.',
    city: 'Buenos Aires',
    category: 'comercio',
  },
}

export function buildFictitiousTestEmail(rubro: SoftwareFactoryRubro): SoftwareFactoryEmailContent {
  const fake = FICTITIOUS_BUSINESSES[rubro]
  const content = buildSoftwareFactoryEmail({
    businessName: fake.businessName,
    city: fake.city,
    category: fake.category,
    searchCategory: fake.category,
  })

  return {
    ...content,
    subject: `[PRUEBA] ${content.subject}`,
  }
}
