-- Level-up additions: error tracking, Brain answer feedback, agent budgets.

CREATE TABLE IF NOT EXISTS app_errors (
  id bigserial PRIMARY KEY,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'client',
  message text NOT NULL,
  stack text,
  url text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_errors_ws_idx ON app_errors(workspace_id, created_at DESC);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS feedback text;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS feedback_note text;

ALTER TABLE agents ADD COLUMN IF NOT EXISTS daily_budget_usd numeric(10,4);
ALTER TABLE agents ADD COLUMN IF NOT EXISTS max_runs_per_day int;
