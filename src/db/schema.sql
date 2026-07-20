-- Schema: prospect_leads
-- Base de datos unificada para todos los módulos del prospector

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$ BEGIN
  CREATE TYPE lead_module AS ENUM ('parrillas', 'misproductos', 'softwarefactory');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE lead_temperature AS ENUM ('hot', 'warm', 'cold');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS prospect_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module lead_module NOT NULL,
  dedup_key TEXT NOT NULL,
  external_id TEXT,

  business_name TEXT NOT NULL,
  category TEXT,
  search_category TEXT,
  city TEXT,
  address TEXT,

  phone TEXT,
  phone_normalized TEXT,
  phones JSONB NOT NULL DEFAULT '[]'::jsonb,
  email TEXT,
  emails JSONB NOT NULL DEFAULT '[]'::jsonb,

  instagram_url TEXT,
  whatsapp_url TEXT,
  facebook_url TEXT,
  website TEXT,
  google_maps_url TEXT,

  rating DECIMAL(4, 2),
  review_count INTEGER,
  description TEXT,
  schedule TEXT,

  has_website BOOLEAN NOT NULL DEFAULT false,
  has_instagram BOOLEAN NOT NULL DEFAULT false,
  has_whatsapp BOOLEAN NOT NULL DEFAULT false,
  has_ecommerce BOOLEAN NOT NULL DEFAULT false,
  has_catalog BOOLEAN NOT NULL DEFAULT false,
  sells_via_whatsapp_likely BOOLEAN NOT NULL DEFAULT false,
  branding_weak_likely BOOLEAN NOT NULL DEFAULT false,

  website_analysis JSONB,
  lead_score INTEGER NOT NULL DEFAULT 0,
  lead_temperature lead_temperature NOT NULL DEFAULT 'cold',
  opportunity_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,

  preferred_channel TEXT,
  priority TEXT,
  wa_link TEXT,

  contactado BOOLEAN NOT NULL DEFAULT false,
  contacted_at TIMESTAMPTZ,
  contact_channel TEXT,
  contact_notes TEXT,

  en_seguimiento BOOLEAN NOT NULL DEFAULT false,
  seguimiento_at TIMESTAMPTZ,

  owner JSONB NOT NULL DEFAULT '{}'::jsonb,

  source_query TEXT,
  scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  enriched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE(module, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_prospect_leads_module ON prospect_leads(module);
CREATE INDEX IF NOT EXISTS idx_prospect_leads_contactado ON prospect_leads(contactado);
CREATE INDEX IF NOT EXISTS idx_prospect_leads_module_contactado ON prospect_leads(module, contactado);
CREATE INDEX IF NOT EXISTS idx_prospect_leads_category ON prospect_leads(category);
CREATE INDEX IF NOT EXISTS idx_prospect_leads_search_category ON prospect_leads(search_category);
CREATE INDEX IF NOT EXISTS idx_prospect_leads_score ON prospect_leads(lead_score DESC);
CREATE INDEX IF NOT EXISTS idx_prospect_leads_scraped_at ON prospect_leads(scraped_at DESC);

ALTER TABLE prospect_leads ADD COLUMN IF NOT EXISTS owner JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE prospect_leads ADD COLUMN IF NOT EXISTS en_seguimiento BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE prospect_leads ADD COLUMN IF NOT EXISTS seguimiento_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_prospect_leads_en_seguimiento ON prospect_leads(en_seguimiento);
CREATE INDEX IF NOT EXISTS idx_prospect_leads_module_seguimiento ON prospect_leads(module, en_seguimiento);
CREATE INDEX IF NOT EXISTS idx_prospect_leads_owner_email ON prospect_leads((owner->'primary'->>'email'));

CREATE OR REPLACE FUNCTION set_prospect_leads_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prospect_leads_updated_at ON prospect_leads;
CREATE TRIGGER trg_prospect_leads_updated_at
  BEFORE UPDATE ON prospect_leads
  FOR EACH ROW
  EXECUTE FUNCTION set_prospect_leads_updated_at();

-- Cobertura de scraping: localidad × rubro ya procesados por módulo
CREATE TABLE IF NOT EXISTS scrape_coverage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module lead_module NOT NULL,
  locality TEXT NOT NULL,
  rubro TEXT NOT NULL,
  leads_count INTEGER NOT NULL DEFAULT 0,
  scraped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE(module, locality, rubro)
);

CREATE INDEX IF NOT EXISTS idx_scrape_coverage_module ON scrape_coverage(module);
CREATE INDEX IF NOT EXISTS idx_scrape_coverage_scraped_at ON scrape_coverage(scraped_at DESC);
