ALTER TABLE `quiz_session` ADD `client_session_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `quiz_session_user_client_id_idx` ON `quiz_session` (`user_id`,`client_session_id`);