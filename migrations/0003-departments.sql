ALTER TABLE applications DROP CONSTRAINT applications_scenario_check;
ALTER TABLE applications ADD CONSTRAINT applications_scenario_check CHECK
  (scenario IN ('standard','flaky-consultant','consultant-exhausted','legal-rejection','missing-report'));
ALTER TABLE applications ADD COLUMN scenario_version integer NOT NULL DEFAULT 1 CHECK(scenario_version=1);

CREATE TABLE inquiries (
  application_id uuid NOT NULL REFERENCES applications(id),
  sequence integer NOT NULL CHECK(sequence BETWEEN 1 AND 20),
  receipt_id uuid UNIQUE NOT NULL REFERENCES audit_entries(receipt_id),
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(application_id,sequence)
);
CREATE TABLE inquiry_replies (
  application_id uuid NOT NULL REFERENCES applications(id),
  sequence integer NOT NULL,
  run_id text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(application_id,sequence),
  FOREIGN KEY(application_id,sequence) REFERENCES inquiries(application_id,sequence)
);
CREATE TABLE work_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES applications(id),
  kind text NOT NULL CHECK(kind IN ('consultant','stamp','permit','validation')),
  job_key text NOT NULL CHECK(length(job_key) BETWEEN 1 AND 80),
  ordinal integer NOT NULL CHECK(ordinal BETWEEN 1 AND 3),
  run_id text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  lease_expires_at timestamptz NOT NULL,
  outcome text NOT NULL DEFAULT 'running' CHECK(outcome IN ('running','succeeded','failed','abandoned')),
  UNIQUE(application_id,kind,job_key,ordinal)
);
CREATE TABLE work_effects (
  application_id uuid NOT NULL REFERENCES applications(id),
  kind text NOT NULL CHECK(kind IN ('consultant','stamp','permit','validation')),
  job_key text NOT NULL CHECK(length(job_key) BETWEEN 1 AND 80),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(application_id,kind,job_key)
);
CREATE TABLE archive_batches (
  run_id text PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES applications(id),
  input_count integer NOT NULL CHECK(input_count BETWEEN 1 AND 3),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE archive_batches ADD CONSTRAINT archive_batch_application UNIQUE(run_id,application_id);
CREATE TABLE archived_reports (
  application_id uuid NOT NULL,
  department_id text NOT NULL,
  first_batch text NOT NULL,
  FOREIGN KEY(first_batch,application_id) REFERENCES archive_batches(run_id,application_id),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(application_id,department_id),
  FOREIGN KEY(application_id,department_id) REFERENCES department_reports(application_id,department_id)
);
CREATE TABLE workflow_observations (
  application_id uuid NOT NULL REFERENCES applications(id),
  run_id text NOT NULL,
  step_id text NOT NULL,
  value jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(application_id,run_id,step_id)
);

ALTER TABLE applications ADD CONSTRAINT supported_workflow CHECK(workflow_version IN ('v1','v2'));
CREATE OR REPLACE FUNCTION guard_application_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('completed','withdrawn','rejected','expired','failed') THEN
    RAISE EXCEPTION 'Terminal applications are immutable' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.id,NEW.session_id,NEW.scenario,NEW.policy,NEW.workflow_version,NEW.created_at,NEW.overall_due_at,NEW.scenario_version)
     IS DISTINCT FROM ROW(OLD.id,OLD.session_id,OLD.scenario,OLD.policy,OLD.workflow_version,OLD.created_at,OLD.overall_due_at,OLD.scenario_version) THEN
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
