ALTER TABLE vault ADD COLUMN scan_id TEXT;
--> statement-breakpoint
CREATE TABLE vault_scan_receipt (
  user_id TEXT NOT NULL,
  scan_id TEXT NOT NULL,
  PRIMARY KEY (user_id, scan_id)
);
--> statement-breakpoint
CREATE TRIGGER vault_scan_insert AFTER INSERT ON vault WHEN NEW.scan_id IS NOT NULL
BEGIN
  INSERT INTO vault_scan_receipt (user_id, scan_id) VALUES (NEW.user_id, NEW.scan_id);
END;
--> statement-breakpoint
CREATE TRIGGER vault_scan_update AFTER UPDATE OF scan_id ON vault WHEN NEW.scan_id IS NOT NULL
BEGIN
  INSERT INTO vault_scan_receipt (user_id, scan_id) VALUES (NEW.user_id, NEW.scan_id);
END;
