-- Normaliza anexos de multas criados por versões antigas do schema.
-- O banco de produção usa url/type/size; o backend atual usa file_url/file_type/file_size.
ALTER TABLE fine_documents
  ADD COLUMN IF NOT EXISTS file_url TEXT,
  ADD COLUMN IF NOT EXISTS file_type VARCHAR(100),
  ADD COLUMN IF NOT EXISTS file_size BIGINT,
  ADD COLUMN IF NOT EXISTS file_name VARCHAR(500),
  ADD COLUMN IF NOT EXISTS name VARCHAR(500),
  ADD COLUMN IF NOT EXISTS category VARCHAR(100) NOT NULL DEFAULT 'outro',
  ADD COLUMN IF NOT EXISTS uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- to_jsonb permite copiar colunas legadas apenas quando existirem no schema.
UPDATE fine_documents
   SET file_url = COALESCE(NULLIF(file_url, ''), NULLIF(to_jsonb(fine_documents)->>'url', '')),
       file_type = COALESCE(NULLIF(file_type, ''), NULLIF(to_jsonb(fine_documents)->>'type', '')),
       file_size = COALESCE(
         file_size,
         CASE
           WHEN (to_jsonb(fine_documents)->>'size') ~ '^[0-9]+$'
           THEN (to_jsonb(fine_documents)->>'size')::BIGINT
           ELSE NULL
         END
       ),
       file_name = COALESCE(NULLIF(file_name, ''), NULLIF(name, '')),
       name = COALESCE(NULLIF(name, ''), NULLIF(file_name, ''), 'Documento'),
       category = COALESCE(NULLIF(category, ''), 'outro'),
       uploaded_at = COALESCE(uploaded_at, created_at, NOW());

ALTER TABLE fine_documents
  ALTER COLUMN category SET DEFAULT 'outro',
  ALTER COLUMN uploaded_at SET DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_fine_documents_tenant_fine_uploaded
  ON fine_documents (tenant_id, fine_id, uploaded_at DESC);
