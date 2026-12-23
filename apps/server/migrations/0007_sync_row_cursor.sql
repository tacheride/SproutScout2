ALTER TABLE `sync_rows` ADD `last_seq` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Existing devices continue to use their operation cursors.
UPDATE sync_rows SET last_seq = latest.seq
FROM (
  SELECT household_id, table_name, row_id, max(seq) AS seq
  FROM ops GROUP BY household_id, table_name, row_id
) AS latest
WHERE sync_rows.household_id = latest.household_id
  AND sync_rows.table_name = latest.table_name
  AND sync_rows.row_id = latest.row_id;
--> statement-breakpoint
-- Writes persist the record before appending its operations, including corrections.
CREATE TRIGGER sync_row_cursor AFTER INSERT ON ops
BEGIN
  UPDATE sync_rows SET last_seq = NEW.seq
  WHERE household_id = NEW.household_id AND table_name = NEW.table_name AND row_id = NEW.row_id;
END;
--> statement-breakpoint
CREATE INDEX `sync_rows_household_seq` ON `sync_rows` (`household_id`,`last_seq`);