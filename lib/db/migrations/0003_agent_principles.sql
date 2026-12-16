CREATE TABLE `agent_principles` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`principle` text NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`project_id` text,
	`task_title` text,
	`evidence` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text,
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `agent_principles_agent_idx` ON `agent_principles` (`agent_id`);
