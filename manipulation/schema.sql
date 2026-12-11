CREATE TABLE IF NOT EXISTS manipulation_runs (
 day TEXT PRIMARY KEY, atr TEXT NOT NULL, rows_json TEXT,
 sheet_at INTEGER, dashboard_done INTEGER NOT NULL DEFAULT 0
);
