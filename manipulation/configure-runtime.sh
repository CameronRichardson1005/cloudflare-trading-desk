#!/bin/bash
set -euo pipefail
set +x
cd "$(dirname "$0")"
python_bin="$HOME/PycharmProjects/Fibonacci_Live_Signals/.venv312/bin/python"
"$python_bin" - <<'PY' | npx --yes wrangler@4.115.0 secret bulk --config wrangler.jsonc
from pathlib import Path
import json
from dotenv import dotenv_values
h=Path.home()
base=h/".config/fibonacci-live-signals"
secrets={}
for file, names in [
    (h/"Downloads/Trading_Bots_Mac_Migration/GitHub_Projects/Professional-Day-Trading-Live/.env",["WEBULL_APP_KEY","WEBULL_APP_SECRET"]),
    (base/"google-sheets.env",["GOOGLE_SPREADSHEET_ID"]),
    (base/"cloudflare.env",["CF_ACCESS_CLIENT_ID","CF_ACCESS_CLIENT_SECRET"]),
    (base/"ingestion.env",["DASHBOARD_INGEST_KEY"])
]:
    values=dotenv_values(file)
    for name in names:
        if not values.get(name): raise SystemExit("Missing setting: "+name)
        secrets[name]=values[name]
creds=Path(dotenv_values(base/"google-sheets.env")["GOOGLE_CREDS_FILE"]).expanduser()
account=json.loads(creds.read_text())
if not account.get("private_key") or not account.get("client_email"): raise SystemExit("Incomplete Google credentials")
secrets["GOOGLE_SERVICE_ACCOUNT_JSON"]=json.dumps(account)
print(json.dumps(secrets))
PY
npx --yes wrangler@4.115.0 d1 execute trading-desk --remote --config wrangler.jsonc --file schema.sql
