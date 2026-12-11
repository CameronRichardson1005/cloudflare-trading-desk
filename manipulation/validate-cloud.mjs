// Staging entry point. Only a scheduled event can start this fixed replay.
import {symbols,headers,atr,opening,evaluate} from "./engine.mjs";
import {history,googleToken} from "./providers.mjs";

async function checkSheets(env, rows, date, token) {
  const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(env.GOOGLE_SPREADSHEET_ID);
  const auth={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  const title="Cloud validation "+date;
  const sheetId=880000000+Number(date.replaceAll("-",""));
  const values=rows.map(row=>({values:row.map(v=>({userEnteredValue:{[typeof v==="number"?"numberValue":typeof v==="boolean"?"boolValue":"stringValue"]:v}}))}));
  const write=await fetch(url+":batchUpdate",{method:"POST",headers:auth,body:JSON.stringify({requests:[
    {addSheet:{properties:{sheetId,title,gridProperties:{rowCount:30,columnCount:17}}}},
    {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:values,fields:"userEnteredValue"}}
  ]})});
  if(!write.ok && write.status!==400) throw Error("Sheets write HTTP "+write.status);
  const read=await fetch(url+"/values/"+encodeURIComponent("'"+title+"'!A1:Q"+rows.length)+"?valueRenderOption=UNFORMATTED_VALUE",{headers:auth});
  if(!read.ok) throw Error("Sheets read HTTP "+read.status);
  const data=await read.json();
  if(JSON.stringify(data.values)!==JSON.stringify(rows)) throw Error("Sheets verification mismatch");
}

async function validate(env) {
  const db=env.DB;
  await db.prepare("CREATE TABLE IF NOT EXISTS manipulation_validation (id TEXT PRIMARY KEY, result TEXT NOT NULL)").run();
  const id="replay-v2";
  const lock=await db.prepare("INSERT OR IGNORE INTO manipulation_validation VALUES (?,?)").bind(id,"running").run();
  if(!lock.meta.changes) return;
  const report={};
  let token;
  try {
    token=await googleToken(env);
    await checkSheets(env,[["Cloudflare Worker","Google Sheets readback"],["manipulation-opening-signals","Connection verified"]],"2026-12-11",token);
    report.sheets="write and readback passed";
  } catch(e) {report.sheets=e.message;}
  try {
    for(const day of ["2026-12-08","2026-12-09","2026-12-10"]) {
      const start=Date.parse(day+"T14:30:00Z"), window={start_time:start,end_time:start+900000};
      const daily=await history(env,"D",150,{end_time:start-1});
      const [minutes,native]=await Promise.all([history(env,"M1",16,window),history(env,"M15",2,window)]);
      const rows=symbols.map(s=>evaluate(s,opening(minutes[s],native[s],start),atr(daily[s],day),"Historical replay",day));
      report[day]={evaluations:rows.length,invest:rows.filter(r=>r[1]==="INVEST").map(r=>r[0])};
      if(token) await checkSheets(env,[headers,...rows],day,token);
    }
  } catch(e) {report.replay=e.message;}
  await db.prepare("UPDATE manipulation_validation SET result=? WHERE id=?").bind(JSON.stringify(report),id).run();
}

export default {async scheduled(event,env){await validate(env);}};
