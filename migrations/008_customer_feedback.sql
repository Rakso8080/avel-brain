-- Customer feedback loop: collect feedback from real customers and link it to a project or idea.

CREATE TABLE IF NOT EXISTS customer_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  idea_id uuid REFERENCES ideas(id) ON DELETE SET NULL,
  customer text NOT NULL DEFAULT 'Customer',
  channel text NOT NULL DEFAULT 'note',
  content text NOT NULL,
  rating int CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS customer_feedback_ws_idx ON customer_feedback(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_feedback_project_idx ON customer_feedback(project_id);
CREATE INDEX IF NOT EXISTS customer_feedback_idea_idx ON customer_feedback(idea_id);
