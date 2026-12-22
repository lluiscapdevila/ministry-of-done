-- P4 sidecars never update the application aggregate.
CREATE TABLE clerk_explanations (
  id uuid PRIMARY KEY,
  application_id uuid NOT NULL UNIQUE REFERENCES applications(id),
  original_run_id text NOT NULL,
  variant text NOT NULL CHECK (variant IN ('plain-v1','formal-v1')),
  experiment_version text NOT NULL CHECK (experiment_version='clerk-v1'),
  mode text NOT NULL CHECK (mode='fixture'),
  facts jsonb NOT NULL,
  fixture text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','ready','failed')),
  output jsonb,
  failure text,
  experiment_ref jsonb,
  attribution_failed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deadline_at timestamptz NOT NULL,
  CHECK ((status='ready')=(output IS NOT NULL)),
  CHECK ((status='failed')=(failure IS NOT NULL))
);
CREATE FUNCTION guard_clerk_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id,NEW.application_id,NEW.original_run_id,NEW.variant,NEW.experiment_version,NEW.mode,NEW.facts,NEW.fixture,NEW.created_at,NEW.deadline_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.application_id,OLD.original_run_id,OLD.variant,OLD.experiment_version,OLD.mode,OLD.facts,OLD.fixture,OLD.created_at,OLD.deadline_at)
    OR (OLD.status<>'pending' AND ROW(NEW.status,NEW.output,NEW.failure) IS DISTINCT FROM ROW(OLD.status,OLD.output,OLD.failure))
    OR (OLD.experiment_ref IS NOT NULL AND NEW.experiment_ref IS DISTINCT FROM OLD.experiment_ref) THEN
    RAISE EXCEPTION 'Clerk evidence is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clerk_update BEFORE UPDATE ON clerk_explanations FOR EACH ROW EXECUTE FUNCTION guard_clerk_update();
CREATE TABLE clerk_budget (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  calls integer NOT NULL DEFAULT 0 CHECK (calls BETWEEN 0 AND 100)
);
INSERT INTO clerk_budget DEFAULT VALUES;
CREATE TABLE clerk_attempts (
  id uuid PRIMARY KEY,
  explanation_id uuid NOT NULL REFERENCES clerk_explanations(id),
  ordinal integer NOT NULL CHECK (ordinal BETWEEN 1 AND 2),
  status text NOT NULL CHECK (status IN ('reserved','succeeded','invalid_output','provider_error','timeout_uncertain')),
  lease_until timestamptz NOT NULL,
  UNIQUE(explanation_id,ordinal)
);
CREATE TABLE clerk_feedback (
  id uuid PRIMARY KEY,
  explanation_id uuid NOT NULL UNIQUE REFERENCES clerk_explanations(id),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE clerk_scores (
  id uuid PRIMARY KEY,
  explanation_id uuid NOT NULL REFERENCES clerk_explanations(id),
  metric text NOT NULL CHECK (metric IN ('schema-valid','concise','clarity')),
  value double precision NOT NULL CHECK (value BETWEEN 0 AND 1),
  accepted_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(explanation_id,metric)
);
CREATE FUNCTION guard_clerk_score() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id,NEW.explanation_id,NEW.metric,NEW.value) IS DISTINCT FROM ROW(OLD.id,OLD.explanation_id,OLD.metric,OLD.value) THEN
    RAISE EXCEPTION 'Score intent is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clerk_score_update BEFORE UPDATE ON clerk_scores FOR EACH ROW EXECUTE FUNCTION guard_clerk_score();
CREATE FUNCTION guard_clerk_feedback() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Feedback is immutable' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER clerk_feedback_update BEFORE UPDATE ON clerk_feedback FOR EACH ROW EXECUTE FUNCTION guard_clerk_feedback();
