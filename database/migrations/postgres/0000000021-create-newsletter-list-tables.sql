-- qb:generated
-- Hand-written, like 0000000018, and deliberately not carrying the
-- `@generated` marker.
--
-- WHY THESE TABLES ARE NEEDED NOW
--
-- On stacks 0.75.755 the framework's SubscriberEmailAction signs every
-- address up through @stacksjs/newsletter, which puts it on a list (the
-- `default` list unless the form names a public one). It writes
-- `email_lists` and `email_list_subscribers` as well as `subscribers`, and
-- the framework withholds POST /api/email/subscribe from an app missing them.
-- 0000000018 made only `subscribers` and `subscriber_emails`, so without this
-- file the signup form would answer 404 once 0.75.755 is live. Filed upstream
-- as stacksjs/stacks#3543.
--
-- SHAPES
--
-- From storage/framework/defaults/app/Models/{EmailList,EmailListSubscriber}.ts.
-- `is_public` and `double_opt_in` are boolean, which is what the newsletter
-- package writes. Statuses are varchar with a CHECK, so the backfill below
-- casts the `subscribers_status_type` enum to text. New tables get the UTC
-- default, as 0000000018 explains.
--
-- THE DEFAULT LIST AND THE BACKFILL
--
-- The default list is the one subscribe() would create on the first signup,
-- made here so the people who signed up before it existed can be put on it.
-- It is single opt-in, as subscribe() makes it when config/email.ts does not
-- turn double opt-in on. Everyone already in `subscribers` joins it in the
-- state they are in, so a campaign reaches who it reached before and nobody
-- who had unsubscribed. Each membership gets its own unsubscribe token, and
-- the old link in earlier emails carries the subscriber uuid, which the
-- framework still honours.
--
-- No comment follows a statement anywhere below, because the runner splits
-- this file on the statement terminator, as 0000000018 explains.
CREATE TABLE IF NOT EXISTS "email_lists" (
  "id" BIGSERIAL PRIMARY KEY,
  "name" varchar(100) not null,
  "slug" varchar(120),
  "description" varchar(500),
  "subscriber_count" integer default 0,
  "active_count" integer default 0,
  "unsubscribed_count" integer default 0,
  "bounced_count" integer default 0,
  "status" varchar(32) not null default 'active' CHECK ("status" IN ('active', 'inactive', 'archived')),
  "is_public" boolean default true,
  "double_opt_in" boolean default true,
  "created_at" timestamp not null default (now() AT TIME ZONE 'utc'),
  "updated_at" timestamp,
  "uuid" varchar(255)
);
CREATE UNIQUE INDEX IF NOT EXISTS "email_lists_slug_unique" ON "email_lists" ("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "email_lists_uuid_unique" ON "email_lists" ("uuid");
CREATE TABLE IF NOT EXISTS "email_list_subscribers" (
  "id" BIGSERIAL PRIMARY KEY,
  "email_list_id" bigint not null REFERENCES "email_lists"("id"),
  "subscriber_id" bigint not null REFERENCES "subscribers"("id"),
  "status" varchar(32) not null default 'subscribed' CHECK ("status" IN ('subscribed', 'unsubscribed', 'pending', 'bounced')),
  "source" varchar(100) default 'api',
  "subscribed_at" timestamp,
  "unsubscribed_at" timestamp,
  "created_at" timestamp not null default (now() AT TIME ZONE 'utc'),
  "updated_at" timestamp,
  "uuid" varchar(255)
);
CREATE UNIQUE INDEX IF NOT EXISTS "email_list_subscribers_uuid_unique" ON "email_list_subscribers" ("uuid");
INSERT INTO "email_lists" ("name", "slug", "double_opt_in", "uuid")
VALUES ('Default', 'default', false, gen_random_uuid()::text)
ON CONFLICT ("slug") DO NOTHING;
INSERT INTO "email_list_subscribers" (
  "email_list_id", "subscriber_id", "status", "source", "subscribed_at", "unsubscribed_at", "uuid"
)
SELECT
  list."id",
  subscriber."id",
  subscriber."status"::text,
  subscriber."source",
  CASE WHEN subscriber."status"::text = 'subscribed' THEN subscriber."created_at" END,
  subscriber."unsubscribed_at",
  gen_random_uuid()::text
FROM "subscribers" AS subscriber
JOIN "email_lists" AS list ON list."slug" = 'default'
WHERE subscriber."email" IS NOT NULL AND trim(subscriber."email") <> ''
  AND NOT EXISTS (
    SELECT 1
    FROM "email_list_subscribers" AS membership
    WHERE membership."email_list_id" = list."id"
      AND membership."subscriber_id" = subscriber."id"
  );
