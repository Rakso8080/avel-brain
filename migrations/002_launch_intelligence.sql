-- AVEL BRAIN — AVEL Launch, compliance, decisions and business intelligence.

CREATE TABLE launch_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  idea_id uuid REFERENCES ideas(id) ON DELETE SET NULL,
  name text NOT NULL,
  concept text NOT NULL DEFAULT '',
  business_type text NOT NULL DEFAULT 'undecided',
  industry text NOT NULL DEFAULT '',
  legal_structure text NOT NULL DEFAULT 'undecided',
  founder_country text NOT NULL DEFAULT '',
  registration_country text NOT NULL DEFAULT '',
  operating_countries jsonb NOT NULL DEFAULT '[]'::jsonb,
  sales_countries jsonb NOT NULL DEFAULT '[]'::jsonb,
  sells_worldwide boolean NOT NULL DEFAULT false,
  remote boolean NOT NULL DEFAULT true,
  budget numeric(14,2),
  currency text NOT NULL DEFAULT 'USD',
  experience text NOT NULL DEFAULT '',
  customer_type text NOT NULL DEFAULT '',
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  current_stage int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'active',
  legal_research_status text NOT NULL DEFAULT 'not_started',
  legal_research_error text,
  legal_research_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX launch_projects_ws_idx ON launch_projects(workspace_id, created_at DESC);

CREATE TABLE launch_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  launch_id uuid NOT NULL REFERENCES launch_projects(id) ON DELETE CASCADE,
  stage int NOT NULL DEFAULT 1,
  title text NOT NULL,
  detail text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'todo',
  required boolean NOT NULL DEFAULT true,
  position int NOT NULL DEFAULT 0,
  evidence text NOT NULL DEFAULT '',
  completed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX launch_tasks_launch_idx ON launch_tasks(launch_id, stage, position);

CREATE TABLE compliance_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  launch_id uuid NOT NULL REFERENCES launch_projects(id) ON DELETE CASCADE,
  country text NOT NULL DEFAULT '',
  area text NOT NULL DEFAULT '',
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  applies_reason text NOT NULL DEFAULT '',
  action text NOT NULL DEFAULT '',
  requirement_type text NOT NULL DEFAULT 'unverified',
  confidence text NOT NULL DEFAULT 'low',
  status text NOT NULL DEFAULT 'not_investigated',
  deadline date,
  source_title text NOT NULL DEFAULT '',
  source_url text NOT NULL DEFAULT '',
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_official boolean NOT NULL DEFAULT false,
  unchecked_source boolean NOT NULL DEFAULT true,
  checked_at timestamptz,
  last_checked_at timestamptz,
  unresolved_questions text NOT NULL DEFAULT '',
  evidence text NOT NULL DEFAULT '',
  responsible text NOT NULL DEFAULT '',
  verified_by uuid REFERENCES users(id) ON DELETE SET NULL,
  verified_at timestamptz,
  completed_at timestamptz,
  content_hash text,
  stale boolean NOT NULL DEFAULT false,
  origin text NOT NULL DEFAULT 'manual',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX compliance_ws_idx ON compliance_requirements(workspace_id, status);
CREATE INDEX compliance_launch_idx ON compliance_requirements(launch_id, created_at DESC);

CREATE TABLE launch_research_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  launch_id uuid NOT NULL REFERENCES launch_projects(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued',
  provider text,
  queries jsonb NOT NULL DEFAULT '[]'::jsonb,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary text,
  error text,
  sources_count int NOT NULL DEFAULT 0,
  requirements_count int NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX launch_research_runs_launch_idx ON launch_research_runs(launch_id, created_at DESC);

CREATE TABLE launch_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  launch_id uuid NOT NULL REFERENCES launch_projects(id) ON DELETE CASCADE,
  stage int NOT NULL DEFAULT 1,
  kind text NOT NULL,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft',
  model text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX launch_documents_launch_idx ON launch_documents(launch_id, created_at DESC);

CREATE TABLE decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  context text NOT NULL DEFAULT '',
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  linked_idea_id uuid REFERENCES ideas(id) ON DELETE SET NULL,
  linked_project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  linked_launch_id uuid REFERENCES launch_projects(id) ON DELETE SET NULL,
  analysis jsonb,
  analysis_model text,
  analyzed_at timestamptz,
  recommended_option text,
  status text NOT NULL DEFAULT 'open',
  chosen_option text,
  decision_note text NOT NULL DEFAULT '',
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  outcome_notes text NOT NULL DEFAULT '',
  outcome_status text NOT NULL DEFAULT 'pending',
  outcome_review_at date,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX decisions_ws_idx ON decisions(workspace_id, created_at DESC);
