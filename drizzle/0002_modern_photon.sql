CREATE TABLE `personnel` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`team_group` text NOT NULL,
	`level` text DEFAULT '' NOT NULL,
	`rest_day` text DEFAULT '' NOT NULL,
	`status` text DEFAULT '在职' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `personnel_name_unique` ON `personnel` (`name`);