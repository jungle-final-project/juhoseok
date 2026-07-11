ALTER TABLE build_graph_layouts
  ADD COLUMN IF NOT EXISTS mounts_json JSONB NOT NULL DEFAULT '{}'::jsonb;
