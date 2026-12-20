-- qb:generated
-- Hand-written, like 0000000018 and 0000000021, and deliberately not carrying
-- the `@generated` marker.
--
-- WHAT IT IS
--
-- The list of addresses mail must not be sent to: hard bounces, complaints,
-- unsubscribes and manual blocks. @stacksjs/email reads it before every send
-- and writes to it when a bounce or complaint comes back.
--
-- WHY IT WAS MISSING
--
-- It is the table of the framework's EmailSuppression model, and with
-- `models.includeFrameworkDefaults` false no migration for it is generated,
-- the same gap 0000000018 describes for the subscriber tables. The flat
-- sqlite corpus has it (1785502251831-create-email_suppressions-table.sql),
-- so local development and the sqlite CI job never noticed. This postgres
-- corpus, which production runs, never had it. Without it the mail layer
-- logs that the table is missing and fails open: every address is sent to,
-- and a bounce or complaint it tries to record is dropped, so an address that
-- bounced or complained is written to again.
--
-- SHAPE
--
-- The same columns and unique index as the model's generated migration and
-- the sqlite corpus. `email` is stored lower-cased and trimmed, which is how
-- it is looked up. `type` is one of bounce, complaint, unsubscribe, manual.
-- New tables get the UTC default, as 0000000018 explains.
--
-- No comment follows a statement anywhere below, because the runner splits
-- this file on the statement terminator, as 0000000018 explains.
CREATE TABLE IF NOT EXISTS "email_suppressions" (
  "id" BIGSERIAL PRIMARY KEY,
  "email" varchar(320) not null,
  "type" varchar(32) not null CHECK ("type" IN ('bounce', 'complaint', 'unsubscribe', 'manual')),
  "reason" text,
  "created_at" timestamp not null default (now() AT TIME ZONE 'utc'),
  "updated_at" timestamp
);
CREATE UNIQUE INDEX IF NOT EXISTS "email_suppressions_email_type_unique" ON "email_suppressions" ("email", "type");
