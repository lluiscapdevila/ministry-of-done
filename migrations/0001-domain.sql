CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE applications (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES sessions(id),
  scenario text NOT NULL CHECK (scenario = 'standard'),
  policy jsonb NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
  workflow_version text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','reviewing','awaiting_signature','reflecting','completed','withdrawn','rejected','expired','failed')),
  version integer NOT NULL CHECK (version >= 1),
  created_at timestamptz NOT NULL,
  overall_due_at timestamptz NOT NULL CHECK (overall_due_at > created_at),
  review_due_at timestamptz,
  signature_due_at timestamptz,
  reflection_due_at timestamptz,
  terminal_at timestamptz,
  UNIQUE (id, session_id),
  CHECK (review_due_at IS NULL OR review_due_at <= overall_due_at),
  CHECK (signature_due_at IS NULL OR signature_due_at <= overall_due_at),
  CHECK (reflection_due_at IS NULL OR reflection_due_at <= overall_due_at),
  CHECK ((status IN ('completed','withdrawn','rejected','expired','failed')) = (terminal_at IS NOT NULL)),
  CHECK (status NOT IN ('reviewing','awaiting_signature','reflecting','completed') OR review_due_at IS NOT NULL),
  CHECK (status NOT IN ('awaiting_signature','reflecting','completed') OR signature_due_at IS NOT NULL),
  CHECK (status NOT IN ('reflecting','completed') OR reflection_due_at IS NOT NULL)
);
CREATE INDEX applications_session ON applications(session_id, created_at);

CREATE FUNCTION guard_application_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('completed','withdrawn','rejected','expired','failed') THEN
    RAISE EXCEPTION 'Terminal applications are immutable' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.id,NEW.session_id,NEW.scenario,NEW.policy,NEW.workflow_version,NEW.created_at,NEW.overall_due_at)
     IS DISTINCT FROM ROW(OLD.id,OLD.session_id,OLD.scenario,OLD.policy,OLD.workflow_version,OLD.created_at,OLD.overall_due_at) THEN
    RAISE EXCEPTION 'Application identity and policy are immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'Application version must advance once' USING ERRCODE = '23514';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
    NEW.status IN ('withdrawn','expired','failed') OR
    (OLD.status = 'queued' AND NEW.status = 'reviewing') OR
    (OLD.status = 'reviewing' AND NEW.status IN ('awaiting_signature','rejected')) OR
    (OLD.status = 'awaiting_signature' AND NEW.status = 'reflecting') OR
    (OLD.status = 'reflecting' AND NEW.status = 'completed')
  ) THEN
    RAISE EXCEPTION 'Invalid application transition' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER application_update BEFORE UPDATE ON applications
  FOR EACH ROW EXECUTE FUNCTION guard_application_update();

CREATE TABLE department_reports (
  application_id uuid NOT NULL REFERENCES applications(id),
  department_id text NOT NULL CHECK (department_id IN ('records','compliance','legal')),
  approved boolean NOT NULL,
  recorded_at timestamptz NOT NULL,
  PRIMARY KEY (application_id, department_id)
);
CREATE TABLE signatures (
  application_id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL,
  FOREIGN KEY (application_id,session_id) REFERENCES applications(id,session_id)
);

CREATE TABLE command_receipts (
  session_id uuid NOT NULL REFERENCES sessions(id),
  command_id uuid NOT NULL,
  application_id uuid NOT NULL REFERENCES applications(id),
  digest text NOT NULL CHECK (length(digest) = 64),
  receipt jsonb NOT NULL,
  PRIMARY KEY (session_id, command_id)
);
CREATE TABLE effect_receipts (
  application_id uuid NOT NULL REFERENCES applications(id),
  workflow_version text NOT NULL,
  effect_name text NOT NULL,
  department_id text NOT NULL,
  digest text NOT NULL CHECK (length(digest) = 64),
  receipt jsonb NOT NULL,
  PRIMARY KEY (application_id,workflow_version,effect_name,department_id)
);
CREATE TABLE audit_entries (
  receipt_id uuid PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES applications(id),
  kind text NOT NULL,
  outcome text NOT NULL,
  from_status text,
  to_status text NOT NULL,
  application_version integer NOT NULL,
  recorded_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX one_completion_effect ON audit_entries(application_id) WHERE kind = 'completed';
CREATE INDEX audit_application ON audit_entries(application_id, recorded_at);

-- P1 persists durable intent. Leasing/publication/acknowledgement arrive in P2.
CREATE TABLE outbox (
  id uuid PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES applications(id),
  receipt_id uuid NOT NULL REFERENCES audit_entries(receipt_id),
  topic text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  UNIQUE (receipt_id,topic)
);
