-- Neural activity feed for the living brain visualisation.
-- Rows are operational signals only (what started, which tool ran, what finished).
-- They never contain model chain-of-thought, secrets or full private content.

CREATE TABLE neural_events (
  id bigserial PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  request_id text,
  op_key text,
  kind text NOT NULL,
  tone text NOT NULL DEFAULT 'neutral',
  status text NOT NULL DEFAULT 'progress',
  region text NOT NULL,
  label text NOT NULL,
  detail text,
  actor_name text,
  agent_key text,
  entity_type text,
  entity_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX neural_events_ws_id_idx ON neural_events (workspace_id, id);
CREATE INDEX neural_events_ws_created_idx ON neural_events (workspace_id, created_at DESC);
