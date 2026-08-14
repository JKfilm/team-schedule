CREATE TABLE `risk_acknowledgements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`risk_key` text NOT NULL,
	`acknowledged_by` text NOT NULL,
	`acknowledged_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `risk_acknowledgements_risk_key_unique` ON `risk_acknowledgements` (`risk_key`);