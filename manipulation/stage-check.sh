#!/bin/bash
set -eu
cd manipulation
node -e 'const fs=require("fs"),c=JSON.parse(fs.readFileSync("wrangler.jsonc"));c.triggers={crons:[]};fs.writeFileSync("staging.json",JSON.stringify(c));c.main="validate-cloud.mjs";c.triggers={crons:["* * * * *"]};fs.writeFileSync("validation.json",JSON.stringify(c))'
restore(){ npx wrangler deploy --config staging.json; }
trap restore EXIT
npx wrangler deploy --config validation.json
for attempt in $(seq 1 45); do
  sleep 20
  if npx wrangler d1 execute trading-desk --remote --config validation.json --command "SELECT result FROM manipulation_validation WHERE id='replay-v3'" --json > check.json 2>/dev/null && node -e 'const r=require("./check.json")[0]?.results?.[0]?.result;if(!r||r==="running")process.exit(1);console.log("VALIDATION RECEIPT",r)'; then exit 0; fi
done
exit 1
