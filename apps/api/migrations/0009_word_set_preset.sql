CREATE TABLE `word_set_preset` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`visible_fields` text NOT NULL,
	`is_published` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT "word_set_preset_visible_fields_json_check" CHECK(json_valid("word_set_preset"."visible_fields"))
);
--> statement-breakpoint
CREATE TABLE `word_set_preset_example` (
	`preset_id` text NOT NULL,
	`position` integer NOT NULL,
	`text` text NOT NULL,
	`meaning` text NOT NULL,
	`part_of_speech` text,
	`phonetic` text,
	`example` text,
	`collocation` text,
	`synonym` text,
	`etymology` text,
	`source` text,
	PRIMARY KEY(`preset_id`, `position`),
	FOREIGN KEY (`preset_id`) REFERENCES `word_set_preset`(`id`) ON UPDATE cascade ON DELETE cascade,
	CONSTRAINT "word_set_preset_example_position_check" CHECK("word_set_preset_example"."position" BETWEEN 1 AND 3)
);
--> statement-breakpoint
ALTER TABLE `word_set` ADD `preset_id` text REFERENCES `word_set_preset`(`id`) ON UPDATE cascade ON DELETE set null;