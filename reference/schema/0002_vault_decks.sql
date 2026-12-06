CREATE TABLE vault_decks (
  user_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  snapshot TEXT NOT NULL
);
