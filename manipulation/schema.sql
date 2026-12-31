CREATE TABLE IF NOT EXISTS manipulation_runs (
 day TEXT PRIMARY KEY, atr TEXT NOT NULL, rows_json TEXT,
 sheet_at INTEGER, dashboard_done INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS manipulation_diagnostics (id INTEGER PRIMARY KEY, day TEXT NOT NULL, trigger_minute INTEGER NOT NULL, invoked_ms INTEGER NOT NULL, outcome TEXT NOT NULL, detail TEXT NOT NULL);
