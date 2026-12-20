CREATE TABLE `areas` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`garden_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`shape` text NOT NULL,
	`width_cm` real,
	`height_cm` real,
	`diameter_cm` real,
	`points_cm` text,
	`x_cm` real NOT NULL,
	`y_cm` real NOT NULL,
	`rotation_deg` real NOT NULL,
	`sun` text NOT NULL,
	`notes` text
);
--> statement-breakpoint
CREATE TABLE `gardens` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`latitude` real,
	`longitude` real,
	`timezone` text NOT NULL,
	`hardiness_zone` text,
	`last_spring_frost` text,
	`first_fall_frost` text,
	`frost_alert_threshold_c` real NOT NULL
);
--> statement-breakpoint
CREATE TABLE `households` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`name` text NOT NULL,
	`invite_code` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `journal_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`garden_id` text NOT NULL,
	`area_id` text,
	`planting_id` text,
	`date` text NOT NULL,
	`text` text NOT NULL,
	`harvest_weight_g` real,
	`photo_ids` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ops` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`device_id` text NOT NULL,
	`hlc` text NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`kind` text NOT NULL,
	`patch` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ops_id_unique` ON `ops` (`id`);--> statement-breakpoint
CREATE TABLE `photos` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`household_id` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`bytes` integer NOT NULL,
	`path` text
);
--> statement-breakpoint
CREATE TABLE `plant_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`household_id` text NOT NULL,
	`plant_id` text NOT NULL,
	`field` text NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `plantings` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`area_id` text NOT NULL,
	`plant_id` text NOT NULL,
	`label` text,
	`method` text NOT NULL,
	`x_cm` real,
	`y_cm` real,
	`region_points_cm` text,
	`region_pattern` text,
	`quantity` integer NOT NULL,
	`spacing_cm_override` real,
	`sow_indoor_date` text,
	`sow_date` text,
	`transplant_date` text,
	`harvest_start` text,
	`harvest_end` text,
	`remove_date` text,
	`status` text NOT NULL,
	`succession_group_id` text,
	`notes` text
);
--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`expires_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`garden_id` text NOT NULL,
	`planting_id` text,
	`area_id` text,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`notes` text,
	`due_date` text NOT NULL,
	`completed_at` text,
	`completed_by_user_id` text,
	`snoozed_until` text,
	`source` text NOT NULL,
	`rule_key` text,
	`user_edited` integer NOT NULL,
	`recurrence` text,
	`assignee_user_id` text
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`clocks` text DEFAULT '{}' NOT NULL,
	`household_id` text NOT NULL,
	`email` text NOT NULL,
	`display_name` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL,
	`calendar_token` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `weather_cache` (
	`garden_id` text PRIMARY KEY NOT NULL,
	`payload` text NOT NULL,
	`fetched_at` text NOT NULL,
	`expires_at` text NOT NULL
);
