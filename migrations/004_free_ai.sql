-- Built-in Free AI provider for every existing workspace.
-- It gives every workspace a key-free connection and an automatic fallback when
-- a configured provider runs out of tokens, is rate-limited or a model is retired.

INSERT INTO providers (workspace_id, kind, label, base_url, status, last_tested_at, created_by)
SELECT w.id, 'free', 'Free AI', NULL, 'connected', now(), NULL
FROM workspaces w
WHERE NOT EXISTS (
  SELECT 1 FROM providers p WHERE p.workspace_id = w.id AND p.kind = 'free'
);

INSERT INTO provider_models (provider_id, model_id, display_name, source, capabilities)
SELECT p.id, m.model_id, m.display_name, 'fetched', '{"methods":["chat"]}'::jsonb
FROM providers p
CROSS JOIN (
  VALUES
    ('free-auto', 'Free Auto · switches between free models'),
    ('openai-fast', 'Pollinations · openai-fast'),
    ('kilo-auto/free', 'Kilo · Auto Free'),
    ('gpt-oss-120b', 'OVHcloud · gpt-oss-120b')
) AS m(model_id, display_name)
WHERE p.kind = 'free'
ON CONFLICT (provider_id, model_id) DO NOTHING;
