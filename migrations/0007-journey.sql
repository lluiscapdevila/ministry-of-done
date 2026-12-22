ALTER TABLE applications DROP CONSTRAINT applications_scenario_check;
ALTER TABLE applications ADD CONSTRAINT applications_scenario_check CHECK
  (scenario IN ('standard','flaky-consultant','consultant-exhausted','legal-rejection','missing-report','ministry-journey-v1'));

-- Execution observations are diagnostic evidence, never authority to complete a case.
CREATE TABLE journey_execution (
  application_id uuid NOT NULL REFERENCES applications(id),
  run_id text NOT NULL CHECK(length(run_id) BETWEEN 1 AND 100),
  function_id text NOT NULL CHECK(length(function_id) BETWEEN 1 AND 120),
  step_id text NOT NULL CHECK(length(step_id) <= 120),
  kind text NOT NULL CHECK(kind IN ('run','requested','returned','started','completed','error','cancelled','scene','fact')),
  attempt integer NOT NULL CHECK(attempt BETWEEN 0 AND 10),
  detail jsonb NOT NULL CHECK(jsonb_typeof(detail)='object'),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(application_id,run_id,step_id,kind,attempt)
);
CREATE INDEX journey_execution_run ON journey_execution(run_id);
CREATE INDEX journey_execution_file_time ON journey_execution(application_id,recorded_at);
