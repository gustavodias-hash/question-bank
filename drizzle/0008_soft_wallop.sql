CREATE TABLE `access_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`accessed_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`country` text,
	`browser` text
);
