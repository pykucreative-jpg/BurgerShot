CREATE TABLE IF NOT EXISTS employees (
 user_id text PRIMARY KEY, username text NOT NULL, ic_name text NOT NULL, hired_by text, hired_by_name text, hired_at timestamptz,
 rank text, plus_count integer NOT NULL DEFAULT 0, minus_count integer NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'active', updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS logs (
 id bigserial PRIMARY KEY, request_id text UNIQUE, category text NOT NULL,
 actor_id text NOT NULL, actor_name text NOT NULL, target_id text, target_name text,
 reason text NOT NULL DEFAULT '', details jsonb NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'pending',
 channel_id text, created_at timestamptz NOT NULL DEFAULT now(), delivered boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS logs_category_date ON logs(category, created_at DESC);
CREATE INDEX IF NOT EXISTS logs_target_date ON logs(target_id, created_at DESC);
CREATE TABLE IF NOT EXISTS leaves (
 id bigserial PRIMARY KEY, user_id text NOT NULL, ic_name text NOT NULL,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 reason text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending',
 channel_id text NOT NULL, approved_by text, approved_by_name text,
 old_nick text, applied_nick text, error text, retry_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(ends_at > starts_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_leave ON leaves(user_id) WHERE status IN ('pending','scheduled','active','starting','ending');
CREATE TABLE IF NOT EXISTS notifications (
 id bigserial PRIMARY KEY, channel_id text NOT NULL, user_id text, title text NOT NULL,
 body text NOT NULL, delivered boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reward_reports (cutoff timestamptz PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS reported_rewards (log_id bigint PRIMARY KEY REFERENCES logs(id), cutoff timestamptz NOT NULL REFERENCES reward_reports(cutoff));

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS role_id text;

CREATE TABLE IF NOT EXISTS course_reminders (day date PRIMARY KEY);

CREATE TABLE IF NOT EXISTS imported_courses (
 message_id text PRIMARY KEY, webhook_id text NOT NULL, event jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE imported_courses ADD COLUMN IF NOT EXISTS event_key text;
ALTER TABLE imported_courses ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 0;
ALTER TABLE imported_courses ADD COLUMN IF NOT EXISTS occurred_at timestamptz;
-- Message ID is the deduplication key. Two real #4 completions may happen
-- within the same two-minute window and both must be counted.
DROP INDEX IF EXISTS imported_courses_event_key;
CREATE TABLE IF NOT EXISTS course_progress (
 user_id text PRIMARY KEY, courses_completed integer NOT NULL DEFAULT 0,
 spins_available integer NOT NULL DEFAULT 0, spins_used integer NOT NULL DEFAULT 0,
 last_course_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wheel_spins (
 id bigserial PRIMARY KEY, user_id text NOT NULL, prize text NOT NULL,
 course_event_id text REFERENCES imported_courses(message_id), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS course_events (
 message_id text PRIMARY KEY, user_id text NOT NULL, player_name text NOT NULL,
 course_number integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS active_course_members (
 user_id text PRIMARY KEY, player_name text NOT NULL, last_seen_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS active_course_members_expires_at ON active_course_members(expires_at);

CREATE TABLE IF NOT EXISTS bot_panels(name text PRIMARY KEY,channel_id text NOT NULL,message_id text NOT NULL);

CREATE TABLE IF NOT EXISTS bingo_tickets (
 id bigserial PRIMARY KEY, user_id text NOT NULL, channel_id text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'open', opened_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz, closed_by text
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_bingo_ticket ON bingo_tickets(user_id) WHERE status='open';
ALTER TABLE bingo_tickets ADD COLUMN IF NOT EXISTS archive_channel_id text;
ALTER TABLE bingo_tickets ADD COLUMN IF NOT EXISTS archive_message_id text;
ALTER TABLE bingo_tickets ADD COLUMN IF NOT EXISTS archive_url text;

CREATE TABLE IF NOT EXISTS bingo_completed_tasks (
 event_key text NOT NULL,
 user_id text NOT NULL,
 task_number integer NOT NULL CHECK(task_number BETWEEN 1 AND 15),
 approved_by text NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(event_key,user_id,task_number)
);

CREATE TABLE IF NOT EXISTS medics (
 id bigserial PRIMARY KEY, full_name text NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS medic_set_issues (
 id bigserial PRIMARY KEY, medic_id bigint NOT NULL REFERENCES medics(id) ON DELETE CASCADE,
 issued_by text NOT NULL, issued_by_name text NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 5),
 issued_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS medic_set_issues_daily ON medic_set_issues(medic_id,issued_at);

CREATE TABLE IF NOT EXISTS delivery_progress (
 user_id text PRIMARY KEY, deliveries integer NOT NULL DEFAULT 0 CHECK(deliveries BETWEEN 0 AND 5),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS delivery_events (
 request_id text NOT NULL, user_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(request_id,user_id)
);

CREATE TABLE IF NOT EXISTS mechanic_deliveries (
 request_id text PRIMARY KEY, delivered_by jsonb NOT NULL, created_by text NOT NULL,
 recipient text, proof_url text, quantity integer NOT NULL CHECK(quantity > 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mechanic_deliveries_weekly ON mechanic_deliveries(created_at);

ALTER TABLE reward_reports ADD COLUMN IF NOT EXISTS settled_at timestamptz;
ALTER TABLE reward_reports ADD COLUMN IF NOT EXISTS settled_by text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS reward_cutoff text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS reward_page integer NOT NULL DEFAULT 0;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS art text;
ALTER TABLE reported_rewards ADD COLUMN IF NOT EXISTS paid_at timestamptz;
ALTER TABLE reported_rewards ADD COLUMN IF NOT EXISTS paid_by text;

CREATE TABLE IF NOT EXISTS imported_webhook_logs(message_id text PRIMARY KEY,webhook_id text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE imported_webhook_logs ADD COLUMN IF NOT EXISTS event jsonb;
ALTER TABLE imported_webhook_logs ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'done';
ALTER TABLE leaves ALTER COLUMN ends_at DROP NOT NULL;
ALTER TABLE imported_webhook_logs ADD COLUMN IF NOT EXISTS retry_at timestamptz;
-- Recover the confirmed gateway-rate-limited promotion only if it is still
-- the latest event for that person and no personnel action was started.
UPDATE imported_webhook_logs i SET status='pending',retry_at=now()
WHERE i.message_id='1555236290411368471' AND i.status='failed' AND i.retry_at IS NULL
AND NOT EXISTS (SELECT 1 FROM logs WHERE request_id='webhook:'||i.message_id)
AND NOT EXISTS (SELECT 1 FROM imported_webhook_logs newer WHERE newer.event->>'person'=i.event->>'person' AND newer.created_at>i.created_at);

CREATE TABLE IF NOT EXISTS bot_settings(key text PRIMARY KEY,value text NOT NULL);

CREATE TABLE IF NOT EXISTS delivery_roster_progress (
 person text PRIMARY KEY,
 assignments integer NOT NULL DEFAULT 0 CHECK(assignments >= 0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS daily_delivery_draws (
 day date PRIMARY KEY,
 fridge_name text NOT NULL,
 deliveries_name text NOT NULL,
 delivered boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(fridge_name <> deliveries_name)
);


