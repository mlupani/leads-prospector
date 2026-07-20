import { logger } from '../config/logger'
import {
  leadRepository,
  scrapedLeadToInput,
  type LeadRepository,
} from '../repositories/LeadRepository'
import type { LeadModule } from '../types/prospect-lead'
import type { MisProductosLead } from '../types/mis-productos-lead'
import { writeJsonFile } from '../utils/persistence'

export class LeadPersistenceService {
  constructor(private readonly repository: LeadRepository = leadRepository) {}

  async saveScrapedLeads(
    leads: MisProductosLead[],
    module: LeadModule,
    options: { jsonBackupFile?: string } = {},
  ): Promise<{ inserted: number; updated: number }> {
    if (leads.length === 0) return { inserted: 0, updated: 0 }

    const inputs = leads.map((lead) =>
      scrapedLeadToInput(lead, module, lead.searchCategory ?? lead.sourceQuery),
    )

    try {
      const result = await this.repository.upsertMany(inputs)
      logger.info({ module, ...result, total: leads.length }, 'Leads persistidos en PostgreSQL')
      return result
    } catch (err) {
      logger.error({ err, module }, 'Error persistiendo leads en PostgreSQL')
      throw err
    } finally {
      if (options.jsonBackupFile) {
        await writeJsonFile(options.jsonBackupFile, leads)
      }
    }
  }
}

export const leadPersistence = new LeadPersistenceService()
