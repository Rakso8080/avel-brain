-- Close the race between two concurrent legal research starts for the same launch.
CREATE UNIQUE INDEX IF NOT EXISTS launch_research_runs_one_active_uidx
  ON launch_research_runs(launch_id)
  WHERE status IN ('queued', 'running');
