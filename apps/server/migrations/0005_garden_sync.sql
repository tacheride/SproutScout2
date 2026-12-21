CREATE TABLE `photo_blobs` (
	`household_id` text NOT NULL,
	`id` text NOT NULL,
	`jpeg` blob NOT NULL,
	PRIMARY KEY(`household_id`, `id`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sync_rows` (
	`household_id` text NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`data` text NOT NULL,
	`clocks` text NOT NULL,
	PRIMARY KEY(`household_id`, `table_name`, `row_id`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `ops` ADD `household_id` text REFERENCES households(id);--> statement-breakpoint
CREATE INDEX `ops_household_seq` ON `ops` (`household_id`,`seq`);