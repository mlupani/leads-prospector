import nodemailer, { Transporter } from 'nodemailer'
import { env } from '../config/env'
import { logger } from '../config/logger'
import { withRetry } from '../utils/retry'

export interface EmailPayload {
  to: string
  subject: string
  html: string
  text?: string
}

export interface EmailResult {
  success: boolean
  messageId?: string
  error?: string
}

export interface SmtpVerifyResult {
  ok: boolean
  error?: string
  hint?: string
  config: {
    host: string
    port: number
    secure: boolean
    user?: string
    fromEmail?: string
    hasPassword: boolean
  }
}

export class EmailService {
  private transporter: Transporter | null = null

  private getTransporter(): Transporter {
    if (this.transporter) return this.transporter

    if (!env.SMTP_USER || !env.SMTP_PASS) {
      throw new Error(
        'SMTP_USER y SMTP_PASS son requeridos. Configuralos en el archivo .env',
      )
    }

    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS?.replace(/\s+/g, ''),
      },
    })

    return this.transporter
  }

  getSmtpConfigSummary(): SmtpVerifyResult['config'] {
    return {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER,
      fromEmail: env.FROM_EMAIL,
      hasPassword: !!env.SMTP_PASS?.trim(),
    }
  }

  private buildSmtpHint(errorMessage: string, config: SmtpVerifyResult['config']): string | undefined {
    if (!config.user || !config.hasPassword) {
      return 'Faltan SMTP_USER o SMTP_PASS en el archivo .env.'
    }
    if (config.host.includes('imap')) {
      return 'SMTP_HOST está apuntando a IMAP (recibir correo). Para enviar usá smtp.gmail.com con puerto 587.'
    }
    if (config.port === 993 || config.port === 143) {
      return `El puerto ${config.port} es de IMAP, no de SMTP. Probá SMTP_PORT=587 y SMTP_SECURE=false.`
    }
    if (/invalid login|username and password|authentication/i.test(errorMessage)) {
      return 'Usuario o contraseña incorrectos. En Gmail/Google Workspace necesitás una contraseña de aplicación (no la contraseña normal de la cuenta).'
    }
    if (/self signed|certificate|TLS|SSL|ECONNREFUSED|ETIMEDOUT|ENOTFOUND/i.test(errorMessage)) {
      return `No se pudo conectar a ${config.host}:${config.port}. Verificá host, puerto y SMTP_SECURE (false para 587, true para 465).`
    }
    return undefined
  }

  /**
   * Verifica la conexión SMTP y devuelve el error real si falla.
   */
  async verifyConnectionDetailed(): Promise<SmtpVerifyResult> {
    const config = this.getSmtpConfigSummary()

    if (!config.user || !config.hasPassword) {
      return {
        ok: false,
        config,
        error: 'SMTP_USER y SMTP_PASS son requeridos en .env',
        hint: 'Configurá SMTP_USER=desarrollos@novaluptech.com y SMTP_PASS con la contraseña de aplicación de Google.',
      }
    }

    try {
      const transport = this.getTransporter()
      await transport.verify()
      logger.info({ host: config.host, port: config.port, user: config.user }, 'Conexión SMTP verificada')
      return { ok: true, config }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      const hint = this.buildSmtpHint(errorMessage, config)
      logger.error({ error: errorMessage, config, hint }, 'Error verificando conexión SMTP')
      return { ok: false, config, error: errorMessage, hint }
    }
  }

  /**
   * Verifica la conexión SMTP.
   */
  async verifyConnection(): Promise<boolean> {
    const result = await this.verifyConnectionDetailed()
    return result.ok
  }

  /**
   * Envía un email con reintentos.
   */
  async sendEmail(payload: EmailPayload): Promise<EmailResult> {
    try {
      const transport = this.getTransporter()

      const info = await withRetry(() =>
        transport.sendMail({
          from: `"${env.FROM_NAME}" <${env.FROM_EMAIL}>`,
          to: payload.to,
          subject: payload.subject,
          html: payload.html,
          text: payload.text ?? this.htmlToText(payload.html),
        }),
      )

      logger.info({ to: payload.to, messageId: info.messageId }, 'Email enviado')
      return { success: true, messageId: info.messageId as string }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      logger.error({ to: payload.to, error: msg }, 'Error enviando email')
      return { success: false, error: msg }
    }
  }

  /**
   * Convierte HTML básico a texto plano (fallback simple).
   */
  private htmlToText(html: string): string {
    return html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .trim()
  }
}
