import type { LeadModule } from './prospect-lead'

export interface ScrapeCoverage {
  id: string
  module: LeadModule
  locality: string
  rubro: string
  leadsCount: number
  scrapedAt: string
}

export interface ScrapeCoverageKey {
  locality: string
  rubro: string
}
