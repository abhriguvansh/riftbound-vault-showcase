CREATE TABLE vault_activity_baseline (
 user_id TEXT PRIMARY KEY NOT NULL,
 recorded_at TEXT NOT NULL,
 owned INTEGER NOT NULL,
 wanted INTEGER NOT NULL,
 decks INTEGER NOT NULL,
 groups INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE vault_activity_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id TEXT NOT NULL,
 scope TEXT NOT NULL,
 revision INTEGER NOT NULL,
 recorded_at TEXT NOT NULL,
 kind TEXT NOT NULL,
 owned_before INTEGER,
 owned_after INTEGER,
 wanted_before INTEGER,
 wanted_after INTEGER,
 UNIQUE (user_id,scope,revision)
);
--> statement-breakpoint
CREATE INDEX vault_activity_user_order ON vault_activity_events(user_id,id DESC);
--> statement-breakpoint
CREATE TABLE vault_activity_changes (
 user_id TEXT NOT NULL,
 scope TEXT NOT NULL,
 revision INTEGER NOT NULL,
 item_key TEXT NOT NULL,
 search_text TEXT NOT NULL,
 before_state TEXT,
 after_state TEXT,
 PRIMARY KEY(user_id,scope,revision,item_key)
);
--> statement-breakpoint
ALTER TABLE vault ADD COLUMN activity_kind TEXT;
--> statement-breakpoint
CREATE TRIGGER vault_activity_collection_insert AFTER INSERT ON vault
BEGIN
 INSERT OR IGNORE INTO vault_activity_baseline (user_id,recorded_at,owned,wanted,decks,groups)
 VALUES (NEW.user_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each('[]')),0),COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each('[]')),0),(SELECT count(*) FROM json_each((SELECT snapshot FROM vault_decks WHERE user_id=NEW.user_id))  WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0),(SELECT count(*) FROM json_each((SELECT snapshot FROM vault_buy_groups WHERE user_id=NEW.user_id)) ));
 INSERT INTO vault_activity_events (user_id,scope,revision,recorded_at,kind,owned_before,owned_after,wanted_before,wanted_after)
 VALUES (NEW.user_id,'collection',NEW.revision,strftime('%Y-%m-%dT%H:%M:%fZ','now'),COALESCE(NEW.activity_kind,'edit'),COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each('[]')),0), COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each(NEW.snapshot)),0), COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each('[]')),0), COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each(NEW.snapshot)),0));
 INSERT INTO vault_activity_changes (user_id,scope,revision,item_key,search_text,before_state,after_state)
 SELECT NEW.user_id,'collection',NEW.revision,item_key,replace(item_key,char(31),' ') || ' ' || COALESCE(json_extract(prior,'$.folders'),'') || ' ' || COALESCE(json_extract(next,'$.folders'),''),CASE WHEN prior IS NOT NULL THEN json_object(
          'name',json_extract(prior,'$.name'),'set',json_extract(prior,'$.set'),
          'number',json_extract(prior,'$.number'),'finish',json_extract(prior,'$.finish'),
          'owned',json_extract(prior,'$.owned'),'wanted',json_extract(prior,'$.wanted'),
          'folders',json(COALESCE(json_extract(prior,'$.folders'),'[]'))) END,CASE WHEN next IS NOT NULL THEN json_object(
          'name',json_extract(next,'$.name'),'set',json_extract(next,'$.set'),
          'number',json_extract(next,'$.number'),'finish',json_extract(next,'$.finish'),
          'owned',json_extract(next,'$.owned'),'wanted',json_extract(next,'$.wanted'),
          'folders',json(COALESCE(json_extract(next,'$.folders'),'[]'))) END
 FROM (
   WITH base AS MATERIALIZED (SELECT lower(trim(COALESCE(json_extract(value,'$.name'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.set'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.number'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.finish'),''))) AS k,value FROM json_each('[]')),
        updated AS MATERIALIZED (SELECT lower(trim(COALESCE(json_extract(value,'$.name'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.set'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.number'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.finish'),''))) AS k,value FROM json_each(NEW.snapshot))
   SELECT updated.k AS item_key,base.value AS prior,updated.value AS next
   FROM updated LEFT JOIN base ON base.k=updated.k WHERE base.value IS NULL OR base.value<>updated.value
   UNION ALL
   SELECT base.k,base.value,NULL FROM base LEFT JOIN updated ON updated.k=base.k WHERE updated.value IS NULL
 );
 DELETE FROM vault_activity_events WHERE user_id=NEW.user_id AND scope='collection' AND revision=NEW.revision AND
   NOT EXISTS (SELECT 1 FROM vault_activity_changes WHERE user_id=NEW.user_id AND scope='collection' AND revision=NEW.revision);
END;
--> statement-breakpoint
CREATE TRIGGER vault_activity_collection_update AFTER UPDATE OF snapshot ON vault WHEN OLD.snapshot<>NEW.snapshot
BEGIN
 INSERT OR IGNORE INTO vault_activity_baseline (user_id,recorded_at,owned,wanted,decks,groups)
 VALUES (NEW.user_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each(OLD.snapshot)),0),COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each(OLD.snapshot)),0),(SELECT count(*) FROM json_each((SELECT snapshot FROM vault_decks WHERE user_id=NEW.user_id))  WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0),(SELECT count(*) FROM json_each((SELECT snapshot FROM vault_buy_groups WHERE user_id=NEW.user_id)) ));
 INSERT INTO vault_activity_events (user_id,scope,revision,recorded_at,kind,owned_before,owned_after,wanted_before,wanted_after)
 VALUES (NEW.user_id,'collection',NEW.revision,strftime('%Y-%m-%dT%H:%M:%fZ','now'),COALESCE(NEW.activity_kind,'edit'),COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each(OLD.snapshot)),0), COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each(NEW.snapshot)),0), COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each(OLD.snapshot)),0), COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each(NEW.snapshot)),0));
 INSERT INTO vault_activity_changes (user_id,scope,revision,item_key,search_text,before_state,after_state)
 SELECT NEW.user_id,'collection',NEW.revision,item_key,replace(item_key,char(31),' ') || ' ' || COALESCE(json_extract(prior,'$.folders'),'') || ' ' || COALESCE(json_extract(next,'$.folders'),''),CASE WHEN prior IS NOT NULL THEN json_object(
          'name',json_extract(prior,'$.name'),'set',json_extract(prior,'$.set'),
          'number',json_extract(prior,'$.number'),'finish',json_extract(prior,'$.finish'),
          'owned',json_extract(prior,'$.owned'),'wanted',json_extract(prior,'$.wanted'),
          'folders',json(COALESCE(json_extract(prior,'$.folders'),'[]'))) END,CASE WHEN next IS NOT NULL THEN json_object(
          'name',json_extract(next,'$.name'),'set',json_extract(next,'$.set'),
          'number',json_extract(next,'$.number'),'finish',json_extract(next,'$.finish'),
          'owned',json_extract(next,'$.owned'),'wanted',json_extract(next,'$.wanted'),
          'folders',json(COALESCE(json_extract(next,'$.folders'),'[]'))) END
 FROM (
   WITH base AS MATERIALIZED (SELECT lower(trim(COALESCE(json_extract(value,'$.name'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.set'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.number'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.finish'),''))) AS k,value FROM json_each(OLD.snapshot)),
        updated AS MATERIALIZED (SELECT lower(trim(COALESCE(json_extract(value,'$.name'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.set'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.number'),''))) || char(31) || lower(trim(COALESCE(json_extract(value,'$.finish'),''))) AS k,value FROM json_each(NEW.snapshot))
   SELECT updated.k AS item_key,base.value AS prior,updated.value AS next
   FROM updated LEFT JOIN base ON base.k=updated.k WHERE base.value IS NULL OR base.value<>updated.value
   UNION ALL
   SELECT base.k,base.value,NULL FROM base LEFT JOIN updated ON updated.k=base.k WHERE updated.value IS NULL
 );
 DELETE FROM vault_activity_events WHERE user_id=NEW.user_id AND scope='collection' AND revision=NEW.revision AND
   NOT EXISTS (SELECT 1 FROM vault_activity_changes WHERE user_id=NEW.user_id AND scope='collection' AND revision=NEW.revision);
END;
--> statement-breakpoint
CREATE TRIGGER vault_activity_decks_insert AFTER INSERT ON vault_decks
BEGIN
 INSERT OR IGNORE INTO vault_activity_baseline (user_id,recorded_at,owned,wanted,decks,groups)
 VALUES (NEW.user_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each((SELECT snapshot FROM vault WHERE user_id=NEW.user_id))),0),COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each((SELECT snapshot FROM vault WHERE user_id=NEW.user_id))),0),(SELECT count(*) FROM json_each('[]')  WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0),(SELECT count(*) FROM json_each((SELECT snapshot FROM vault_buy_groups WHERE user_id=NEW.user_id)) ));
 INSERT INTO vault_activity_events (user_id,scope,revision,recorded_at,kind,owned_before,owned_after,wanted_before,wanted_after)
 VALUES (NEW.user_id,'decks',NEW.revision,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'decks',NULL,NULL,NULL,NULL);
 INSERT INTO vault_activity_changes (user_id,scope,revision,item_key,search_text,before_state,after_state)
 SELECT NEW.user_id,'decks',NEW.revision,item_key,COALESCE(prior,'') || ' ' || COALESCE(next,''),prior,next
 FROM (
   WITH base AS MATERIALIZED (SELECT json_extract(value,'$.id') AS k,value FROM json_each('[]') WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0),
        updated AS MATERIALIZED (SELECT json_extract(value,'$.id') AS k,value FROM json_each(NEW.snapshot) WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0)
   SELECT updated.k AS item_key,base.value AS prior,updated.value AS next
   FROM updated LEFT JOIN base ON base.k=updated.k WHERE base.value IS NULL OR base.value<>updated.value
   UNION ALL
   SELECT base.k,base.value,NULL FROM base LEFT JOIN updated ON updated.k=base.k WHERE updated.value IS NULL
 );
 DELETE FROM vault_activity_events WHERE user_id=NEW.user_id AND scope='decks' AND revision=NEW.revision AND
   NOT EXISTS (SELECT 1 FROM vault_activity_changes WHERE user_id=NEW.user_id AND scope='decks' AND revision=NEW.revision);
END;
--> statement-breakpoint
CREATE TRIGGER vault_activity_decks_update AFTER UPDATE OF snapshot ON vault_decks WHEN OLD.snapshot<>NEW.snapshot
BEGIN
 INSERT OR IGNORE INTO vault_activity_baseline (user_id,recorded_at,owned,wanted,decks,groups)
 VALUES (NEW.user_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each((SELECT snapshot FROM vault WHERE user_id=NEW.user_id))),0),COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each((SELECT snapshot FROM vault WHERE user_id=NEW.user_id))),0),(SELECT count(*) FROM json_each(OLD.snapshot)  WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0),(SELECT count(*) FROM json_each((SELECT snapshot FROM vault_buy_groups WHERE user_id=NEW.user_id)) ));
 INSERT INTO vault_activity_events (user_id,scope,revision,recorded_at,kind,owned_before,owned_after,wanted_before,wanted_after)
 VALUES (NEW.user_id,'decks',NEW.revision,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'decks',NULL,NULL,NULL,NULL);
 INSERT INTO vault_activity_changes (user_id,scope,revision,item_key,search_text,before_state,after_state)
 SELECT NEW.user_id,'decks',NEW.revision,item_key,COALESCE(prior,'') || ' ' || COALESCE(next,''),prior,next
 FROM (
   WITH base AS MATERIALIZED (SELECT json_extract(value,'$.id') AS k,value FROM json_each(OLD.snapshot) WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0),
        updated AS MATERIALIZED (SELECT json_extract(value,'$.id') AS k,value FROM json_each(NEW.snapshot) WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0)
   SELECT updated.k AS item_key,base.value AS prior,updated.value AS next
   FROM updated LEFT JOIN base ON base.k=updated.k WHERE base.value IS NULL OR base.value<>updated.value
   UNION ALL
   SELECT base.k,base.value,NULL FROM base LEFT JOIN updated ON updated.k=base.k WHERE updated.value IS NULL
 );
 DELETE FROM vault_activity_events WHERE user_id=NEW.user_id AND scope='decks' AND revision=NEW.revision AND
   NOT EXISTS (SELECT 1 FROM vault_activity_changes WHERE user_id=NEW.user_id AND scope='decks' AND revision=NEW.revision);
END;
--> statement-breakpoint
CREATE TRIGGER vault_activity_groups_insert AFTER INSERT ON vault_buy_groups
BEGIN
 INSERT OR IGNORE INTO vault_activity_baseline (user_id,recorded_at,owned,wanted,decks,groups)
 VALUES (NEW.user_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each((SELECT snapshot FROM vault WHERE user_id=NEW.user_id))),0),COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each((SELECT snapshot FROM vault WHERE user_id=NEW.user_id))),0),(SELECT count(*) FROM json_each((SELECT snapshot FROM vault_decks WHERE user_id=NEW.user_id))  WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0),(SELECT count(*) FROM json_each('[]') ));
 INSERT INTO vault_activity_events (user_id,scope,revision,recorded_at,kind,owned_before,owned_after,wanted_before,wanted_after)
 VALUES (NEW.user_id,'groups',NEW.revision,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'groups',NULL,NULL,NULL,NULL);
 INSERT INTO vault_activity_changes (user_id,scope,revision,item_key,search_text,before_state,after_state)
 SELECT NEW.user_id,'groups',NEW.revision,item_key,COALESCE(prior,'') || ' ' || COALESCE(next,''),prior,next
 FROM (
   WITH base AS MATERIALIZED (SELECT json_extract(value,'$.id') AS k,value FROM json_each('[]')),
        updated AS MATERIALIZED (SELECT json_extract(value,'$.id') AS k,value FROM json_each(NEW.snapshot))
   SELECT updated.k AS item_key,base.value AS prior,updated.value AS next
   FROM updated LEFT JOIN base ON base.k=updated.k WHERE base.value IS NULL OR base.value<>updated.value
   UNION ALL
   SELECT base.k,base.value,NULL FROM base LEFT JOIN updated ON updated.k=base.k WHERE updated.value IS NULL
 );
 DELETE FROM vault_activity_events WHERE user_id=NEW.user_id AND scope='groups' AND revision=NEW.revision AND
   NOT EXISTS (SELECT 1 FROM vault_activity_changes WHERE user_id=NEW.user_id AND scope='groups' AND revision=NEW.revision);
END;
--> statement-breakpoint
CREATE TRIGGER vault_activity_groups_update AFTER UPDATE OF snapshot ON vault_buy_groups WHEN OLD.snapshot<>NEW.snapshot
BEGIN
 INSERT OR IGNORE INTO vault_activity_baseline (user_id,recorded_at,owned,wanted,decks,groups)
 VALUES (NEW.user_id,strftime('%Y-%m-%dT%H:%M:%fZ','now'),COALESCE((SELECT sum(CAST(json_extract(value,'$.owned') AS INTEGER)) FROM json_each((SELECT snapshot FROM vault WHERE user_id=NEW.user_id))),0),COALESCE((SELECT sum(CAST(json_extract(value,'$.wanted') AS INTEGER)) FROM json_each((SELECT snapshot FROM vault WHERE user_id=NEW.user_id))),0),(SELECT count(*) FROM json_each((SELECT snapshot FROM vault_decks WHERE user_id=NEW.user_id))  WHERE COALESCE(json_extract(value,'$.storageOnly'),0)=0 AND json_array_length(json_extract(value,'$.cards'))>0),(SELECT count(*) FROM json_each(OLD.snapshot) ));
 INSERT INTO vault_activity_events (user_id,scope,revision,recorded_at,kind,owned_before,owned_after,wanted_before,wanted_after)
 VALUES (NEW.user_id,'groups',NEW.revision,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'groups',NULL,NULL,NULL,NULL);
 INSERT INTO vault_activity_changes (user_id,scope,revision,item_key,search_text,before_state,after_state)
 SELECT NEW.user_id,'groups',NEW.revision,item_key,COALESCE(prior,'') || ' ' || COALESCE(next,''),prior,next
 FROM (
   WITH base AS MATERIALIZED (SELECT json_extract(value,'$.id') AS k,value FROM json_each(OLD.snapshot)),
        updated AS MATERIALIZED (SELECT json_extract(value,'$.id') AS k,value FROM json_each(NEW.snapshot))
   SELECT updated.k AS item_key,base.value AS prior,updated.value AS next
   FROM updated LEFT JOIN base ON base.k=updated.k WHERE base.value IS NULL OR base.value<>updated.value
   UNION ALL
   SELECT base.k,base.value,NULL FROM base LEFT JOIN updated ON updated.k=base.k WHERE updated.value IS NULL
 );
 DELETE FROM vault_activity_events WHERE user_id=NEW.user_id AND scope='groups' AND revision=NEW.revision AND
   NOT EXISTS (SELECT 1 FROM vault_activity_changes WHERE user_id=NEW.user_id AND scope='groups' AND revision=NEW.revision);
END;
