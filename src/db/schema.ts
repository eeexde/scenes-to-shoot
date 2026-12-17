/** Ordered migrations. Index 0 brings user_version 0 -> 1, and so on. */
export const MIGRATIONS: string[] = [
  `
CREATE TABLE cards (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  steps TEXT NOT NULL DEFAULT '[]',
  lens TEXT NOT NULL DEFAULT 'main',
  angle TEXT NOT NULL DEFAULT '',
  move TEXT NOT NULL DEFAULT '',
  light TEXT NOT NULL DEFAULT 'any',
  length_sec REAL NOT NULL DEFAULT 3,
  tags TEXT NOT NULL DEFAULT '[]',
  screenshots TEXT NOT NULL DEFAULT '[]',
  link TEXT,
  platform TEXT,
  creator TEXT,
  is_draft INTEGER NOT NULL DEFAULT 0,
  is_starter INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE recipes (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  template_link TEXT
);

CREATE TABLE slots (
  id TEXT PRIMARY KEY NOT NULL,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  card_id TEXT NOT NULL,
  length_sec REAL NOT NULL,
  UNIQUE (recipe_id, position)
);

CREATE TABLE trips (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT
);

CREATE TABLE trip_recipes (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, recipe_id)
);

CREATE TABLE clips (
  id TEXT PRIMARY KEY NOT NULL,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  slot_id TEXT NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
  uri TEXT NOT NULL,
  duration_sec REAL NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  fps REAL NOT NULL,
  source TEXT NOT NULL,
  chosen INTEGER NOT NULL DEFAULT 0,
  album_asset_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_slots_recipe ON slots(recipe_id);
CREATE INDEX idx_clips_slot ON clips(slot_id);
CREATE INDEX idx_clips_trip ON clips(trip_id);
`,
  `
CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
`,
];
