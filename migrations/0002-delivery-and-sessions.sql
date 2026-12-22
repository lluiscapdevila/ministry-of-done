CREATE TABLE session_credentials (
  session_id uuid PRIMARY KEY REFERENCES sessions(id),
  credential_hash text UNIQUE NOT NULL CHECK (length(credential_hash)=64),
  expires_at timestamptz NOT NULL
);
CREATE TABLE admission_guard (id integer PRIMARY KEY CHECK(id=1));
INSERT INTO admission_guard VALUES(1);
CREATE TABLE request_budgets (
  scope text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  used integer NOT NULL CHECK(used>0)
);

ALTER TABLE outbox
  ADD COLUMN status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','leased','sent','blocked')),
  ADD COLUMN attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN cycle_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN lease_token uuid,
  ADD COLUMN lease_until timestamptz,
  ADD COLUMN last_error text,
  ADD COLUMN sent_at timestamptz,
  ADD CONSTRAINT leased_owner CHECK((status='leased') = (lease_token IS NOT NULL AND lease_until IS NOT NULL));
CREATE INDEX outbox_delivery ON outbox(status,next_attempt_at,created_at);
CREATE TABLE outbox_attempts (
  message_id uuid NOT NULL REFERENCES outbox(id),
  attempt integer NOT NULL,
  lease_token uuid NOT NULL UNIQUE,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  outcome text NOT NULL DEFAULT 'claimed',
  PRIMARY KEY(message_id,attempt)
);
CREATE TABLE workflow_progress (
  application_id uuid PRIMARY KEY REFERENCES applications(id),
  last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recovery_generation integer NOT NULL DEFAULT 0,
  recovery_blocked boolean NOT NULL DEFAULT false
);
CREATE TABLE outbox_redrives (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  message_id uuid NOT NULL REFERENCES outbox(id),
  previous_attempts integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
