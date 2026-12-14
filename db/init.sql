CREATE TABLE IF NOT EXISTS links (
    id SERIAL PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    original_url TEXT NOT NULL,
    clicks INTEGER NOT NULL DEFAULT 0 CHECK (clicks >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT links_code_format_chk CHECK (code ~ '^[A-Za-z0-9_-]{4,20}$')
);

CREATE INDEX IF NOT EXISTS idx_links_created_at ON links (created_at DESC);