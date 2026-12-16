ALTER TABLE `memory_docs` ADD `agent_id` text REFERENCES agents(id);--> statement-breakpoint
CREATE INDEX `memory_docs_agent_idx` ON `memory_docs` (`agent_id`);