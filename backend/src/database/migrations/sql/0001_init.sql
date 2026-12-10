-- IdeaLoop AI — initial schema (database-design.md §2–§5, Phase 2 updates).
-- Source of truth for the database. Applied by TypeORM migration 0001Init.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ───────────────────────── Enumerations ─────────────────────────
CREATE TYPE idea_status AS ENUM ('DRAFT','SUBMITTED','AI_EVALUATED','UNDER_REVIEW','NEEDS_REVISION','COMMITTEE_REVIEW','APPROVED','REJECTED','PARKED','IN_IMPLEMENTATION','COMPLETED','MERGED','WITHDRAWN');
CREATE TYPE idea_source AS ENUM ('USER','SAMPLE_DATASET');
CREATE TYPE ai_method AS ENUM ('LLM','MULTI_AGENT','HEURISTIC_FALLBACK','EMBEDDING','LEXICAL_FALLBACK','TEMPLATE_FALLBACK','SIGNALS_ONLY');
CREATE TYPE ai_job_status AS ENUM ('PENDING','RUNNING','SUCCEEDED','PARTIAL','FAILED');
CREATE TYPE ai_job_type AS ENUM ('FULL_PIPELINE','EVALUATION','DUPLICATES','SUGGESTIONS');
CREATE TYPE provider_adapter_type AS ENUM ('ANTHROPIC','OPENAI_COMPATIBLE','FAKE');
CREATE TYPE credential_source AS ENUM ('ENV','ENCRYPTED_DB');
CREATE TYPE model_status AS ENUM ('ENABLED','DISABLED');
CREATE TYPE model_availability AS ENUM ('UP','DEGRADED','DOWN','UNKNOWN');
CREATE TYPE agent_kind AS ENUM ('EVALUATOR','SYSTEM');
CREATE TYPE agent_status AS ENUM ('DRAFT','ACTIVE','INACTIVE','ARCHIVED');
CREATE TYPE agent_version_status AS ENUM ('DRAFT','PUBLISHED','SUPERSEDED');
CREATE TYPE criterion_role AS ENUM ('PRIMARY','SUPPORTING');
CREATE TYPE category_agent_role AS ENUM ('MANDATORY','DEFAULT','OPTIONAL');
CREATE TYPE selection_mode AS ENUM ('AUTOMATIC','HYBRID','MANUAL');
CREATE TYPE category_assignment_source AS ENUM ('AI','MANUAL');
CREATE TYPE classification_status AS ENUM ('CONFIDENT','UNCERTAIN','MANUAL');
CREATE TYPE evaluation_run_status AS ENUM ('PLANNED','AWAITING_SELECTION','RUNNING','AGGREGATING','COMPLETED','PARTIAL','FAILED','CANCELLED');
CREATE TYPE run_trigger AS ENUM ('SUBMISSION','RESUBMISSION','MANUAL_RERUN','CATEGORY_CHANGE');
CREATE TYPE run_agent_status AS ENUM ('PENDING','RUNNING','SUCCEEDED','FAILED','CANCELLED');
CREATE TYPE execution_outcome AS ENUM ('SUCCEEDED','INVALID_OUTPUT','TIMEOUT','RATE_LIMITED','PROVIDER_ERROR','MODEL_UNAVAILABLE','CANCELLED');
CREATE TYPE execution_purpose AS ENUM ('EVALUATION','TEST');
CREATE TYPE usage_purpose AS ENUM ('CLASSIFICATION','AGENT_EVALUATION','SYNTHESIS','DUPLICATE_ADJUDICATION','SUGGESTIONS','AGENT_TEST');
CREATE TYPE report_status AS ENUM ('COMPLETE','PARTIAL','INSUFFICIENT','HEURISTIC');
CREATE TYPE advisory_recommendation AS ENUM ('PROCEED','PROCEED_WITH_CHANGES','NEEDS_MORE_INFO','NOT_RECOMMENDED');
CREATE TYPE rerun_reason_code AS ENUM ('NEW_INFORMATION','INCORRECT_CATEGORY','AGENT_FAILURE','MISSING_PERSPECTIVE','SUSPECTED_AI_ERROR','OTHER');
CREATE TYPE confidence AS ENUM ('LOW','MEDIUM','HIGH');
CREATE TYPE clarity_status AS ENUM ('CLEAR','NEEDS_CLARIFICATION');
CREATE TYPE similarity_relationship AS ENUM ('POTENTIAL_DUPLICATE','RELATED');
CREATE TYPE similarity_action AS ENUM ('MERGE','LINK','KEEP_SEPARATE');
CREATE TYPE similarity_status AS ENUM ('OPEN','LINKED','MERGED','DISMISSED');
CREATE TYPE link_type AS ENUM ('RELATED','DEPENDS_ON','DUPLICATE_OF','MERGED_INTO');
CREATE TYPE contribution_type AS ENUM ('SUBMITTER','CO_AUTHOR','MERGED_FROM');
CREATE TYPE suggestion_category AS ENUM ('PROBLEM_STATEMENT','MVP_SCOPE','EDGE_CASE','RISK','SUCCESS_METRIC','REFINEMENT','CLARIFICATION_QUESTION');
CREATE TYPE suggestion_status AS ENUM ('PROPOSED','ACCEPTED','DISMISSED','APPLIED');
CREATE TYPE priority AS ENUM ('HIGH','MEDIUM','LOW');
CREATE TYPE review_stage AS ENUM ('REVIEW','COMMITTEE');
CREATE TYPE review_status AS ENUM ('ASSIGNED','IN_PROGRESS','SUBMITTED','DECLINED','EXPIRED');
CREATE TYPE recommendation AS ENUM ('APPROVE','REJECT','PARK','NEEDS_REVISION');
CREATE TYPE decision AS ENUM ('APPROVED','REJECTED','PARKED','NEEDS_REVISION');
CREATE TYPE comment_type AS ENUM ('GENERAL','QUESTION','FEEDBACK','DECISION_NOTE','SYSTEM');
CREATE TYPE comment_visibility AS ENUM ('PUBLIC','REVIEWERS_ONLY');
CREATE TYPE project_status AS ENUM ('PLANNED','ACTIVE','ON_HOLD','COMPLETED','CANCELLED');
CREATE TYPE project_health AS ENUM ('ON_TRACK','AT_RISK','OFF_TRACK');
CREATE TYPE milestone_status AS ENUM ('NOT_STARTED','IN_PROGRESS','DONE','BLOCKED','CANCELLED');
CREATE TYPE update_type AS ENUM ('PROGRESS','RISK','BLOCKER','MILESTONE','STATUS_CHANGE');
CREATE TYPE metric_type AS ENUM ('TIME_SAVED','COST_SAVED','REVENUE','ERROR_REDUCTION','COMPLIANCE','SATISFACTION','OTHER');
CREATE TYPE metric_direction AS ENUM ('INCREASE','DECREASE');
CREATE TYPE metric_aggregation AS ENUM ('SUM','LATEST');
CREATE TYPE metric_source AS ENUM ('MANUAL','AI_SUGGESTED_ACCEPTED');
CREATE TYPE notification_type AS ENUM ('IDEA_SUBMITTED','AI_EVALUATION_READY','DUPLICATE_FOUND','REVIEW_ASSIGNED','REVIEW_DUE_SOON','REVISION_REQUESTED','STATUS_CHANGED','DECISION_MADE','COMMENT_REPLY','MENTION','IMPLEMENTATION_ASSIGNED','MILESTONE_DUE','IMPACT_RECORDED','AGENT_SELECTION_REQUIRED','EVALUATION_PARTIAL');

-- ───────────────────────── Identity and organisation ─────────────────────────
CREATE TABLE departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  description text,
  head_user_id uuid,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  job_title text,
  department_id uuid NOT NULL REFERENCES departments(id),
  avatar_url text,
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  failed_login_count int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE departments ADD CONSTRAINT departments_head_fk FOREIGN KEY (head_user_id) REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  is_system boolean NOT NULL DEFAULT true
);
CREATE TABLE permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z_]+:[a-z_]+$'),
  module text NOT NULL,
  description text
);
CREATE TABLE role_permissions (
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);
CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES users(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  family_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  replaced_by_id uuid REFERENCES refresh_tokens(id),
  user_agent text,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE strategic_themes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  display_order smallint NOT NULL DEFAULT 0
);
CREATE TABLE system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ───────────────────────── AI registry: providers, models, agents ─────────────────────────
CREATE TABLE ai_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  display_name text NOT NULL,
  adapter_type provider_adapter_type NOT NULL,
  base_url text,
  credential_source credential_source NOT NULL DEFAULT 'ENV',
  credential_env_var text CHECK (credential_env_var IS NULL OR credential_env_var ~ '^[A-Z][A-Z0-9_]{2,63}$'),
  credential_ciphertext bytea,
  credential_iv bytea,
  credential_tag bytea,
  credential_updated_at timestamptz,
  rate_limit_rpm int CHECK (rate_limit_rpm IS NULL OR rate_limit_rpm > 0),
  is_enabled boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT provider_env_credential CHECK (adapter_type = 'FAKE' OR (credential_source = 'ENV') = (credential_env_var IS NOT NULL))
);
CREATE TABLE ai_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES ai_providers(id) ON DELETE RESTRICT,
  model_key text NOT NULL,
  display_name text NOT NULL,
  tier text,
  capabilities jsonb NOT NULL,
  default_params jsonb NOT NULL DEFAULT '{}',
  pricing jsonb,
  status model_status NOT NULL DEFAULT 'ENABLED',
  availability model_availability NOT NULL DEFAULT 'UNKNOWN',
  last_checked_at timestamptz,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, model_key)
);

CREATE TABLE ai_agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z][a-z0-9-]{2,60}$'),
  name text NOT NULL,
  description text,
  kind agent_kind NOT NULL,
  status agent_status NOT NULL DEFAULT 'DRAFT',
  is_baseline boolean NOT NULL DEFAULT false,
  priority smallint NOT NULL DEFAULT 50 CHECK (priority BETWEEN 1 AND 100),
  current_version_id uuid,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ai_agent_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  version_number int NOT NULL,
  status agent_version_status NOT NULL DEFAULT 'DRAFT',
  responsibilities text NOT NULL,
  system_instructions text NOT NULL,
  context_sources text[] NOT NULL,
  output_schema_key text NOT NULL,
  custom_findings_fields jsonb NOT NULL DEFAULT '[]',
  primary_model_id uuid NOT NULL REFERENCES ai_models(id) ON DELETE RESTRICT,
  fallback_model_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(fallback_model_ids) <= 3),
  model_params jsonb NOT NULL DEFAULT '{}',
  timeout_ms int NOT NULL CHECK (timeout_ms BETWEEN 5000 AND 120000),
  max_retries smallint NOT NULL CHECK (max_retries BETWEEN 0 AND 3),
  change_note text,
  config_hash text NOT NULL,
  created_by uuid REFERENCES users(id),
  published_by uuid REFERENCES users(id),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id, version_number),
  CONSTRAINT published_needs_note CHECK (status = 'DRAFT' OR change_note IS NOT NULL)
);
CREATE UNIQUE INDEX ai_agent_versions_one_draft ON ai_agent_versions(agent_id) WHERE status = 'DRAFT';
ALTER TABLE ai_agents ADD CONSTRAINT ai_agents_current_version_fk FOREIGN KEY (current_version_id) REFERENCES ai_agent_versions(id) DEFERRABLE INITIALLY DEFERRED;

-- Immutability of published versions (database-design §4.9).
CREATE FUNCTION ai_agent_versions_immutable() RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('PUBLISHED','SUPERSEDED') THEN
    IF NEW.status = 'SUPERSEDED' AND OLD.status = 'PUBLISHED'
       AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Published agent versions are immutable (version %)', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER ai_agent_versions_immutable_trg BEFORE UPDATE ON ai_agent_versions FOR EACH ROW EXECUTE FUNCTION ai_agent_versions_immutable();

CREATE TABLE evaluation_criteria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  rubric jsonb NOT NULL,
  weight numeric(5,2) NOT NULL CHECK (weight BETWEEN 0 AND 100),
  is_active boolean NOT NULL DEFAULT true,
  higher_is_better boolean NOT NULL DEFAULT true,
  coverage_agent_id uuid REFERENCES ai_agents(id),
  display_order smallint NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ai_agent_evaluation_criteria (
  agent_version_id uuid NOT NULL REFERENCES ai_agent_versions(id) ON DELETE CASCADE,
  criterion_code text NOT NULL REFERENCES evaluation_criteria(code),
  role criterion_role NOT NULL,
  PRIMARY KEY (agent_version_id, criterion_code)
);

CREATE TABLE idea_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  description text NOT NULL,
  keywords text[] NOT NULL DEFAULT '{}',
  department_priors jsonb NOT NULL DEFAULT '{}',
  default_for_department_ids uuid[] NOT NULL DEFAULT '{}',
  selection_mode selection_mode NOT NULL DEFAULT 'AUTOMATIC' CHECK (selection_mode <> 'MANUAL'),
  mandatory_criteria text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  display_order smallint NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ai_agent_categories (
  category_id uuid NOT NULL REFERENCES idea_categories(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
  role category_agent_role NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (category_id, agent_id)
);
CREATE INDEX ai_agent_categories_agent ON ai_agent_categories(agent_id);

-- ───────────────────────── Ideas ─────────────────────────
CREATE SEQUENCE idea_reference_seq START 100;
CREATE TABLE ideas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 150),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 5000),
  problem_statement text CHECK (char_length(problem_statement) <= 2000),
  proposed_solution text CHECK (char_length(proposed_solution) <= 3000),
  expected_impact text CHECK (char_length(expected_impact) <= 1000),
  target_users text CHECK (char_length(target_users) <= 500),
  estimated_effort text CHECK (estimated_effort IN ('S','M','L','XL')),
  department_id uuid NOT NULL REFERENCES departments(id),
  submitter_id uuid NOT NULL REFERENCES users(id),
  status idea_status NOT NULL DEFAULT 'DRAFT',
  source idea_source NOT NULL DEFAULT 'USER',
  current_version int NOT NULL DEFAULT 0,
  revision_count int NOT NULL DEFAULT 0 CHECK (revision_count >= 0),
  merged_into_id uuid REFERENCES ideas(id),
  latest_overall_score numeric(5,2),
  needs_clarification boolean NOT NULL DEFAULT false,
  suggested_category_ids uuid[] NOT NULL DEFAULT '{}',
  row_version int NOT NULL DEFAULT 0,
  submitted_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ideas_not_self_merged CHECK (merged_into_id IS NULL OR merged_into_id <> id),
  CONSTRAINT ideas_merged_consistent CHECK ((status = 'MERGED') = (merged_into_id IS NOT NULL)),
  CONSTRAINT ideas_submitted_fields CHECK (status = 'DRAFT' OR (char_length(description) >= 20 AND expected_impact IS NOT NULL))
);
CREATE INDEX ideas_status_updated ON ideas(status, updated_at DESC);
CREATE INDEX ideas_department_status ON ideas(department_id, status);
CREATE INDEX ideas_submitter_updated ON ideas(submitter_id, updated_at DESC);
CREATE INDEX ideas_score ON ideas(latest_overall_score DESC NULLS LAST);
CREATE INDEX ideas_submitted_at ON ideas(submitted_at);
CREATE INDEX ideas_fts ON ideas USING gin (to_tsvector('english', title || ' ' || description));

CREATE TABLE idea_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  version_number int NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  problem_statement text,
  proposed_solution text,
  expected_impact text,
  target_users text,
  change_summary text,
  applied_suggestion_ids uuid[] NOT NULL DEFAULT '{}',
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (idea_id, version_number)
);
CREATE TABLE idea_tags (
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  tag text NOT NULL CHECK (char_length(tag) BETWEEN 1 AND 40 AND tag = lower(tag)),
  PRIMARY KEY (idea_id, tag)
);
CREATE TABLE idea_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  from_status idea_status,
  to_status idea_status NOT NULL,
  changed_by uuid REFERENCES users(id),
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idea_status_history_idea ON idea_status_history(idea_id, created_at);
CREATE TABLE idea_contributors (
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  contribution_type contribution_type NOT NULL,
  source_idea_id uuid REFERENCES ideas(id),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (idea_id, user_id, contribution_type)
);

-- ───────────────────────── AI results ─────────────────────────
CREATE TABLE ai_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  idea_version_number int NOT NULL,
  job_type ai_job_type NOT NULL,
  status ai_job_status NOT NULL DEFAULT 'PENDING',
  steps jsonb NOT NULL DEFAULT '[]',
  attempts smallint NOT NULL DEFAULT 0,
  error_code text,
  error_message text,
  triggered_by uuid REFERENCES users(id),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_jobs_status ON ai_jobs(status);
CREATE INDEX ai_jobs_idea ON ai_jobs(idea_id, created_at DESC);

CREATE TABLE ai_evaluation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  idea_version_number int NOT NULL,
  ai_job_id uuid REFERENCES ai_jobs(id),
  trigger run_trigger NOT NULL,
  mode selection_mode NOT NULL,
  mode_upgraded_reason text,
  status evaluation_run_status NOT NULL DEFAULT 'PLANNED',
  classification_status classification_status NOT NULL,
  excluded_agents jsonb NOT NULL DEFAULT '[]',
  coverage_gaps_acknowledged boolean NOT NULL DEFAULT false,
  rerun_reason_code rerun_reason_code,
  override_reason text CHECK (override_reason IS NULL OR char_length(override_reason) BETWEEN 20 AND 500),
  estimate jsonb,
  requested_by uuid REFERENCES users(id),
  started_by uuid REFERENCES users(id),
  autostart_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  error_code text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rerun_needs_reason CHECK (trigger <> 'MANUAL_RERUN' OR (rerun_reason_code IS NOT NULL AND override_reason IS NOT NULL))
);
CREATE UNIQUE INDEX ai_evaluation_runs_one_active ON ai_evaluation_runs(idea_id) WHERE status IN ('PLANNED','AWAITING_SELECTION','RUNNING','AGGREGATING');
CREATE INDEX ai_evaluation_runs_idea ON ai_evaluation_runs(idea_id, created_at DESC);
CREATE INDEX ai_evaluation_runs_autostart ON ai_evaluation_runs(status, autostart_at);

CREATE TABLE idea_category_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES idea_categories(id),
  idea_version_number int NOT NULL,
  source category_assignment_source NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  confidence numeric(4,3) CHECK (confidence BETWEEN 0 AND 1),
  signal_score numeric(4,3),
  llm_confidence numeric(4,3),
  rationale text NOT NULL,
  method ai_method,
  evaluation_run_id uuid REFERENCES ai_evaluation_runs(id),
  agent_version_id uuid REFERENCES ai_agent_versions(id),
  model_id uuid REFERENCES ai_models(id),
  assigned_by uuid REFERENCES users(id),
  is_active boolean NOT NULL DEFAULT true,
  deactivated_at timestamptz,
  deactivated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idea_category_assignments_active ON idea_category_assignments(idea_id, category_id) WHERE is_active;
CREATE UNIQUE INDEX idea_category_assignments_primary ON idea_category_assignments(idea_id) WHERE is_active AND is_primary;
CREATE INDEX idea_category_assignments_category ON idea_category_assignments(category_id) WHERE is_active;

CREATE TABLE ai_evaluation_run_agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES ai_evaluation_runs(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL REFERENCES ai_agents(id),
  agent_version_id uuid NOT NULL REFERENCES ai_agent_versions(id),
  selection_reasons jsonb NOT NULL,
  is_mandatory boolean NOT NULL,
  planned_model_chain uuid[] NOT NULL,
  execution_order smallint NOT NULL,
  status run_agent_status NOT NULL DEFAULT 'PENDING',
  final_model_id uuid REFERENCES ai_models(id),
  used_fallback boolean NOT NULL DEFAULT false,
  attempt_count smallint NOT NULL DEFAULT 0,
  started_at timestamptz,
  finished_at timestamptz,
  last_error_code text,
  UNIQUE (run_id, agent_id)
);
CREATE INDEX ai_evaluation_run_agents_order ON ai_evaluation_run_agents(run_id, execution_order);
CREATE INDEX ai_evaluation_run_agents_version ON ai_evaluation_run_agents(agent_version_id);

CREATE TABLE ai_agent_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose execution_purpose NOT NULL,
  run_agent_id uuid REFERENCES ai_evaluation_run_agents(id) ON DELETE CASCADE,
  agent_version_id uuid NOT NULL REFERENCES ai_agent_versions(id),
  model_id uuid REFERENCES ai_models(id),
  attempt_number smallint NOT NULL,
  triggered_by uuid REFERENCES users(id),
  outcome execution_outcome,
  validation_errors jsonb,
  repair_attempted boolean NOT NULL DEFAULT false,
  error_code text,
  error_message text,
  raw_output jsonb,
  test_input jsonb,
  latency_ms int,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT execution_run_agent CHECK (purpose = 'TEST' OR run_agent_id IS NOT NULL),
  UNIQUE (run_agent_id, attempt_number)
);
CREATE INDEX ai_agent_executions_version ON ai_agent_executions(agent_version_id, started_at DESC);
CREATE INDEX ai_agent_executions_model ON ai_agent_executions(model_id, started_at);

CREATE TABLE ai_agent_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_agent_id uuid UNIQUE REFERENCES ai_evaluation_run_agents(id) ON DELETE CASCADE,
  execution_id uuid NOT NULL UNIQUE REFERENCES ai_agent_executions(id) ON DELETE CASCADE,
  criterion_assessments jsonb NOT NULL,
  information_sufficiency text NOT NULL,
  summary text NOT NULL,
  strengths jsonb NOT NULL,
  concerns jsonb NOT NULL,
  risks jsonb NOT NULL,
  recommendations jsonb NOT NULL,
  clarification_questions jsonb NOT NULL,
  effort_estimate jsonb,
  advisory_recommendation advisory_recommendation NOT NULL,
  custom_findings jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ai_model_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  model_id uuid NOT NULL REFERENCES ai_models(id) ON DELETE RESTRICT,
  provider_id uuid NOT NULL REFERENCES ai_providers(id) ON DELETE RESTRICT,
  purpose usage_purpose NOT NULL,
  idea_id uuid REFERENCES ideas(id) ON DELETE SET NULL,
  agent_execution_id uuid REFERENCES ai_agent_executions(id) ON DELETE SET NULL,
  input_tokens int NOT NULL DEFAULT 0,
  output_tokens int NOT NULL DEFAULT 0,
  estimated_cost numeric(12,6),
  price_snapshot jsonb,
  latency_ms int NOT NULL,
  outcome execution_outcome NOT NULL,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_model_usage_logs_model ON ai_model_usage_logs(model_id, created_at);
CREATE INDEX ai_model_usage_logs_purpose ON ai_model_usage_logs(purpose, created_at);
CREATE INDEX ai_model_usage_logs_created ON ai_model_usage_logs(created_at);

CREATE TABLE idea_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  idea_version_number int NOT NULL,
  ai_job_id uuid REFERENCES ai_jobs(id),
  evaluation_run_id uuid REFERENCES ai_evaluation_runs(id),
  aggregation_sequence smallint NOT NULL DEFAULT 1,
  report_status report_status NOT NULL,
  overall_score numeric(5,2) CHECK (overall_score BETWEEN 0 AND 100),
  score_low numeric(5,2),
  score_high numeric(5,2),
  agent_completion numeric(4,3) NOT NULL,
  criterion_coverage numeric(4,3) NOT NULL,
  missing jsonb NOT NULL DEFAULT '[]',
  conflicts jsonb NOT NULL DEFAULT '[]',
  calculation jsonb NOT NULL,
  effort_estimate jsonb,
  advisory_summary jsonb NOT NULL DEFAULT '{}',
  reduced_scope boolean NOT NULL DEFAULT false,
  recommendations jsonb NOT NULL DEFAULT '[]',
  confidence confidence NOT NULL,
  clarity_status clarity_status NOT NULL,
  information_completeness numeric(4,3),
  clarification_questions jsonb NOT NULL DEFAULT '[]',
  summary text NOT NULL CHECK (char_length(summary) <= 600),
  strengths jsonb NOT NULL,
  weaknesses jsonb NOT NULL,
  risks jsonb NOT NULL,
  aligned_theme_ids uuid[] NOT NULL DEFAULT '{}',
  weights_snapshot jsonb NOT NULL,
  method ai_method NOT NULL,
  synthesis_agent_version_id uuid REFERENCES ai_agent_versions(id),
  synthesis_model_id uuid REFERENCES ai_models(id),
  is_current boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (evaluation_run_id, aggregation_sequence),
  CONSTRAINT eval_score_needed CHECK (report_status = 'INSUFFICIENT' OR overall_score IS NOT NULL),
  CONSTRAINT eval_range CHECK (overall_score IS NULL OR (score_low <= overall_score AND overall_score <= score_high))
);
CREATE UNIQUE INDEX idea_evaluations_current ON idea_evaluations(idea_id) WHERE is_current;

CREATE TABLE evaluation_criterion_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_id uuid NOT NULL REFERENCES idea_evaluations(id) ON DELETE CASCADE,
  criterion_code text NOT NULL REFERENCES evaluation_criteria(code),
  is_covered boolean NOT NULL,
  rating numeric(2,1) CHECK (rating BETWEEN 1 AND 5),
  score numeric(5,2),
  weight numeric(5,2) NOT NULL,
  rationale text NOT NULL CHECK (char_length(rationale) <= 800),
  evidence jsonb NOT NULL DEFAULT '[]',
  assumptions jsonb NOT NULL DEFAULT '[]',
  contributor_count smallint NOT NULL,
  spread numeric(2,1),
  has_conflict boolean NOT NULL DEFAULT false,
  specialist_covered boolean NOT NULL,
  UNIQUE (evaluation_id, criterion_code)
);

CREATE TABLE idea_embeddings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  idea_version_number int NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  dimensions smallint NOT NULL,
  embedding vector NOT NULL,
  content_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (idea_id, model)
);

CREATE TABLE idea_similarities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_a_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  idea_b_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  cosine_similarity numeric(5,4) NOT NULL CHECK (cosine_similarity BETWEEN -1 AND 1),
  lexical_overlap numeric(5,4),
  relationship similarity_relationship NOT NULL,
  verdict text,
  overlap_summary text NOT NULL,
  shared_concepts jsonb NOT NULL,
  differences jsonb NOT NULL,
  recommended_action similarity_action NOT NULL,
  recommendation_rationale text NOT NULL,
  method ai_method NOT NULL,
  agent_version_id uuid REFERENCES ai_agent_versions(id),
  model_id uuid REFERENCES ai_models(id),
  status similarity_status NOT NULL DEFAULT 'OPEN',
  resolved_by uuid REFERENCES users(id),
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT similarity_canonical CHECK (idea_a_id < idea_b_id),
  UNIQUE (idea_a_id, idea_b_id)
);
CREATE INDEX idea_similarities_b ON idea_similarities(idea_b_id);

CREATE TABLE idea_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  target_idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  link_type link_type NOT NULL,
  similarity_id uuid REFERENCES idea_similarities(id),
  note text,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_idea_id, target_idea_id, link_type),
  CONSTRAINT link_not_self CHECK (source_idea_id <> target_idea_id)
);

CREATE TABLE idea_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  ai_job_id uuid REFERENCES ai_jobs(id),
  idea_version_number int NOT NULL,
  category suggestion_category NOT NULL,
  title text NOT NULL CHECK (char_length(title) <= 120),
  body text NOT NULL CHECK (char_length(body) <= 1500),
  details jsonb,
  priority priority NOT NULL,
  status suggestion_status NOT NULL DEFAULT 'PROPOSED',
  responded_by uuid REFERENCES users(id),
  responded_at timestamptz,
  applied_in_version int,
  source_agent_slugs text[] NOT NULL DEFAULT '{}',
  method ai_method NOT NULL,
  agent_version_id uuid REFERENCES ai_agent_versions(id),
  model_id uuid REFERENCES ai_models(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idea_suggestions_idea ON idea_suggestions(idea_id, status);

-- ───────────────────────── Review, decisions, discussion ─────────────────────────
CREATE TABLE idea_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  idea_version_number int NOT NULL,
  reviewer_id uuid NOT NULL REFERENCES users(id),
  stage review_stage NOT NULL,
  status review_status NOT NULL DEFAULT 'ASSIGNED',
  assigned_by uuid REFERENCES users(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL,
  recommendation recommendation,
  criterion_ratings jsonb,
  feedback text CHECK (char_length(feedback) <= 5000),
  revision_requests jsonb NOT NULL DEFAULT '[]',
  committee_note text,
  decline_reason text,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (idea_id, reviewer_id, stage, idea_version_number),
  CONSTRAINT review_submitted_complete CHECK (status <> 'SUBMITTED' OR (recommendation IS NOT NULL AND feedback IS NOT NULL))
);
CREATE INDEX idea_reviews_queue ON idea_reviews(reviewer_id, status, due_at);

CREATE TABLE idea_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  idea_version_number int NOT NULL,
  decision decision NOT NULL,
  rationale text NOT NULL CHECK (char_length(rationale) >= 20),
  conditions text,
  vote_summary jsonb,
  revisit_on date,
  implementation_owner_id uuid REFERENCES users(id),
  decided_by uuid NOT NULL REFERENCES users(id),
  decided_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT parked_needs_revisit CHECK (decision <> 'PARKED' OR revisit_on IS NOT NULL)
);

CREATE TABLE idea_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES idea_comments(id),
  author_id uuid REFERENCES users(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  comment_type comment_type NOT NULL DEFAULT 'GENERAL',
  visibility comment_visibility NOT NULL DEFAULT 'PUBLIC',
  mentions uuid[] NOT NULL DEFAULT '{}',
  is_edited boolean NOT NULL DEFAULT false,
  is_demo_data boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idea_comments_idea ON idea_comments(idea_id, created_at);

-- ───────────────────────── Implementation and impact ─────────────────────────
CREATE TABLE implementation_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idea_id uuid NOT NULL REFERENCES ideas(id),
  owner_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  objective text,
  status project_status NOT NULL DEFAULT 'PLANNED',
  health project_health NOT NULL DEFAULT 'ON_TRACK',
  start_date date,
  target_end_date date,
  actual_end_date date,
  budget_planned numeric(14,2),
  budget_actual numeric(14,2),
  progress_pct numeric(5,2) NOT NULL DEFAULT 0,
  cancel_reason text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_dates CHECK (target_end_date IS NULL OR start_date IS NULL OR target_end_date >= start_date)
);
-- One live project per idea; a cancelled project can be followed by a new one (T17).
CREATE UNIQUE INDEX implementation_projects_one_live ON implementation_projects(idea_id) WHERE status <> 'CANCELLED';
CREATE INDEX implementation_projects_owner ON implementation_projects(owner_id, status);

CREATE TABLE implementation_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES implementation_projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  owner_id uuid REFERENCES users(id),
  due_date date,
  status milestone_status NOT NULL DEFAULT 'NOT_STARTED',
  weight smallint NOT NULL DEFAULT 1 CHECK (weight BETWEEN 1 AND 10),
  display_order smallint NOT NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX implementation_milestones_order ON implementation_milestones(project_id, display_order);

CREATE TABLE implementation_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES implementation_projects(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id),
  update_type update_type NOT NULL,
  body text NOT NULL,
  health_snapshot project_health,
  progress_snapshot numeric(5,2),
  is_demo_data boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE impact_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES implementation_projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  metric_type metric_type NOT NULL,
  unit text NOT NULL,
  direction metric_direction NOT NULL,
  aggregation metric_aggregation NOT NULL,
  baseline_value numeric,
  planned_value numeric NOT NULL,
  target_date date,
  measurement_method text NOT NULL,
  source metric_source NOT NULL DEFAULT 'MANUAL',
  source_suggestion_id uuid REFERENCES idea_suggestions(id),
  is_demo_data boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE impact_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_id uuid NOT NULL REFERENCES impact_metrics(id) ON DELETE CASCADE,
  measured_on date NOT NULL,
  actual_value numeric NOT NULL,
  notes text,
  evidence_url text,
  is_demo_data boolean NOT NULL DEFAULT false,
  recorded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (metric_id, measured_on)
);

-- ───────────────────────── Notifications and audit ─────────────────────────
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type notification_type NOT NULL,
  title text NOT NULL,
  body text,
  entity_type text,
  entity_id uuid,
  link_path text,
  read_at timestamptz,
  email_logged boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications(user_id, read_at, created_at DESC);

CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  before jsonb,
  after jsonb,
  request_id text,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_entity ON audit_logs(entity_type, entity_id, created_at);
