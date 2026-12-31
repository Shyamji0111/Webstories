-- Bharat Plus Webstorie — Cloudflare D1 SQLite Schema (v4 Dual-Language + Live Keywords)
-- Apply locally or remotely with:
--   npx wrangler d1 execute <DB_NAME> --file=./schema.sql --remote

CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_hash TEXT UNIQUE NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL,
  title_hi TEXT,
  content_hi TEXT,
  slides_hi_json TEXT,
  title_en TEXT,
  content_en TEXT,
  slides_en_json TEXT,
  images_json TEXT NOT NULL,
  keywords_used TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts (slug);
CREATE INDEX IF NOT EXISTS idx_posts_source_hash ON posts (source_hash);
CREATE INDEX IF NOT EXISTS idx_posts_category ON posts (category);
CREATE INDEX IF NOT EXISTS idx_posts_created_at_desc ON posts (created_at DESC);


-- Image BLOB storage used by /image/{id} and the automated publisher.
CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  image_data BLOB NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/webp',
  image_size INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  alt_text TEXT,
  image_prompt TEXT,
  image_source TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_images_post_id ON images (post_id);
