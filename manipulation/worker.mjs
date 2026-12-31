import {symbols,atr,opening,evaluate} from "./engine.mjs";
import {history,googleToken,publish,prepare,ready} from "./providers.mjs";

const eastern=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const holidays=new Set(("2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 "+
"2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24 "+
"2028-01-17 2028-02-21 2028-04-14 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-11-23 2028-12-25").split(" "));

export function clock(time) {
  const p=Object.fromEntries(eastern.formatToParts(time).map(x=>[x.type,x.value]));
  const date=[p.year,p.month,p.day].join("-");
  if (+p.year>2028) throw Error("Refresh NYSE calendar");
  if ([0,6].includes(new Date(time).getUTCDay()) || holidays.has(date) || p.hour!=="09") return;
  const start=Math.floor(time/60000)*60000+(30-Number(p.minute))*60000;
  return {date,start,minute:Number(p.minute)};
}

async function execute(time,env,d) {
  const session=clock(time);
  if (!session) return;
  const {date,start}=session;
  let minute=session.minute;
  const close=start+900000, invoked=Date.now();

  const sql=(stmt,...args)=>env.DB.prepare(stmt).bind(...args);
  const get=()=>sql("SELECT * FROM manipulation_runs WHERE day=?",date).first();
  const pendingState=get();

  // Start OAuth alongside market data, even when the warm-up invocation was missed.
  const tokenReady = minute >= 44 && minute <= 45
    ? measure(d,"oauth",()=>googleToken(env)).then(token => ({token,prepared:measure(d,"sheetReady",()=>ready(env,token,date)).catch(()=>false)}), error => ({error}))
    : null;
  let state=await pendingState;
  if (state?.dashboard_done) { d.skip=true; return; }
  if (!state) {
    const daily=await measure(d,"daily",()=>history(env,"D",400));
    const values=symbols.map(s=>atr(daily[s],date));
    state=await sql("INSERT OR IGNORE INTO manipulation_runs(day,atr) VALUES (?,?) RETURNING *",date,JSON.stringify(values)).first() ?? await get();
  }
  if ((minute===20 || minute===40) && !state.rows_json && Date.now()<start+900000) {
    const token=await measure(d,"oauth",()=>googleToken(env));
    if (minute===40 && await measure(d,"sheetReady",()=>ready(env,token,date)).catch(()=>false)) return;
    try { await measure(d,"prepare",()=>prepare(env,token,date)); }
    catch { console.warn("Sheet preparation skipped; atomic creation available at close"); }
    return;
  }
  if (minute===44) {

    const wait=start+900000-Date.now();
    if (wait>0) await new Promise(resolve=>setTimeout(resolve,wait));
    minute=45;
  }
  if (minute<45) return;
  if (!state.rows_json) {
    if(Date.now()<start+900000) throw Error("Opening candle still forming");
    const window={start_time:start,end_time:start+900000};
    d.stage="webull";
    const timings=d.attempts;
    const fetchRows=async()=>{
      const trace={offsetMs:Date.now()-close};
      timings.push(trace);
      const timed=async(span,count)=>{
        const before=Date.now();
        try { return await history(env,span,count,window); }
        catch(error) { trace[span+"Error"]=reason(error); throw error; }
        finally { trace[span]=Date.now()-before; }
      };
      let minutes,native;
      try { [minutes,native]=await Promise.all([timed("M1",16),timed("M15",2)]); }
      catch(error){
        // Retry transport failures only. Leave rate limits and auth to the scheduled recovery.
        if(session.minute!==44 || !(error.name==="TimeoutError" || error.name==="TypeError" || /HTTP 5[0-9]{2}$/.test(error.message))) throw error;
        trace.transportFailure=true;
        return symbols.map(s=>[s,"WARNING"]);
      }
      const calculationStart=Date.now();

      const values=JSON.parse(state.atr);
      const updated=new Date().toLocaleString("en-US",{timeZone:"America/New_York",timeZoneName:"short"});
      const result=symbols.map((s,i)=>{
        const detail={};
        try {
          if (!(values[i]>0)) throw Error("ATR unavailable");
          return evaluate(s,opening(minutes[s],native[s],start,detail),values[i],updated,date);
        } catch(error) {
          (trace.failures??={})[s]={...detail,reason:reason(error)};
          return [s,"WARNING",...Array(12).fill(""),error.message,updated,date];
        }
      });
      trace.calculationMs=Date.now()-calculationStart;
      trace.warnings=result.filter(row=>row[1]==="WARNING").length;
      return result;
    };
    const started=Date.now();
    let rows = await fetchRows();
    const firstResponse=Date.now();
    let attempts=1;
    // Retry delayed bars within the target window, reserving time for Sheets.
    for (const delay of [200, 350, 550, 800]) {
      if (minute !== 45 || !rows.some(row => row[1] === "WARNING")) break;
      if (Date.now() + delay > start + 903500) break;
      await new Promise(resolve => setTimeout(resolve, delay));
      attempts++;
      rows = await fetchRows();
    }
    // Keep the warmed invocation available if early validation fails and
    // the independent 09:45 trigger arrives late. Never accept partial bars.
    if(session.minute===44 && rows.some(row=>row[1]==="WARNING")){
      for(const offset of [4100,6000,9000,13000,19000,27000]){
        const delay=close+offset-Date.now();
        if(delay<=0) continue;
        await new Promise(resolve=>setTimeout(resolve,delay));
        if((await get())?.rows_json) return;
        attempts++;
        rows=await fetchRows();
        if(!rows.some(row=>row[1]==="WARNING")) break;
      }
    }
    console.log(JSON.stringify({date,timings,trigger:session.minute,invokedMs:invoked-close,firstFetchMs:started-close,firstResponseMs:firstResponse-close,attempts,readyMs:Date.now()-close,warnings:rows.filter(r=>r[1]==="WARNING").length}));
    if (minute<49 && rows.some(row=>row[1]==="WARNING")) throw Error("Opening data incomplete; retry scheduled");
    d.stage="commitRows";
    const winner=await sql("UPDATE manipulation_runs SET rows_json=? WHERE day=? AND rows_json IS NULL RETURNING *",JSON.stringify(rows),date).first();
    // Only the invocation that committed the rows initiates publication.
    // A later scheduled invocation recovers any interrupted write.
    if (!winner) return;
    state=winner;
  }
  const rows=JSON.parse(state.rows_json);
  if (!state.sheet_at) {
    const {token, error,prepared} = tokenReady ? await tokenReady : {token:await measure(d,"oauth",()=>googleToken(env))};
    if (error) { d.stage="oauth"; throw error; }
    // Publish as soon as the closed candle and committed rows are ready.
    const staged=await (prepared ?? measure(d,"sheetReady",()=>ready(env,token,date)).catch(()=>false));
    const publishStarted=Date.now();
    if(publishStarted<start+900000) throw Error("Opening candle still forming");
    d.stage="sheets";
    await measure(d,"publish",()=>publish(env,token,date,rows,staged));
    const acknowledged=Date.now();
    d.sheetOffsetMs=acknowledged-close;
    d.stage="receipt";
    state=await sql("UPDATE manipulation_runs SET sheet_at=COALESCE(sheet_at,?) WHERE day=? RETURNING sheet_at",acknowledged,date).first();
    console.log(JSON.stringify({date,staged,sheetsStartedAfterCloseMs:publishStarted-start-900000,sheetsRequestMs:acknowledged-publishStarted,sheetsAcknowledgedAfterCloseMs:acknowledged-start-900000}));
  }
  d.stage="dashboard";
  const payload={id:"cloud-manipulation-"+date,tradingDate:date,updatedAt:new Date(state.sheet_at).toISOString(),source:"LIVE_MANIPULATION",dataFeed:"WEBULL",status:rows.some(r=>r[1]==="WARNING")?"INCOMPLETE":"COMPLETE",symbols:rows.map(r=>({
    symbol:r[0],signal:r[1],barsProcessed:r[1]==="WARNING"?0:15,barsExpected:15,detail:r[14],
    ...(r[1]==="INVEST"?{levels:{buy:r[2],target:r[3],stop:r[4],tradingStop:r[5]}}:{})
  }))};
  // The dashboard reads these sessions directly from its bound D1 database.
  const encoded=JSON.stringify(payload);
  const processed=payload.symbols.reduce((n,s)=>n+s.barsProcessed,0);
  await sql("INSERT INTO trading_sessions (id,trading_date,source,status,updated_at,total_bars,expected_bars,payload) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
    payload.id,date,payload.source,payload.status,payload.updatedAt,processed,15*symbols.length,encoded).run();
  const saved=await sql("SELECT payload FROM trading_sessions WHERE id=?",payload.id).first();
  if(saved?.payload!==encoded) throw Error("Dashboard session readback mismatch");
  await sql("UPDATE manipulation_runs SET dashboard_done=1 WHERE day=?",date).run();
}


function reason(error) {
  // Never store arbitrary messages, URLs, request bodies or tokens.
  const known=["Opening candle mismatch","Incomplete opening window","ATR unavailable","Opening candle still forming","Opening data incomplete; retry scheduled","Dashboard session readback mismatch","Invalid Webull bar","Missing Webull bars","Conflicting Webull bars"];
  const code=known.includes(error?.message)?error.message:
    /HTTP \d{3}$/.exec(error?.message)?.[0] ??
    (["TimeoutError","TypeError","SyntaxError","AbortError"].includes(error?.name)?error.name:"other");
  return symbols.includes(error?.barSymbol)?error.barSymbol+" "+code:code;
}

async function measure(d,key,fn) {
  const start=Date.now(), timing=d[key]={};
  try { return await fn(); }
  catch(error) { timing.error=reason(error); throw error; }
  finally { timing.ms=Date.now()-start; }
}

export default {async scheduled(event,env){
  const time=event.scheduledTime, session=clock(time);
  if(!session) return;
  const invoked=Date.now(), d={stage:"state",attempts:[],offsetMs:invoked-session.start-900000};
  try { await execute(time,env,d); }
  catch(error) { d.error=reason(error); throw error; }
  finally {
    if(!d.skip) {
      d.retries=Math.max(0,d.attempts.length-1);
      d.elapsedMs=Date.now()-invoked;
      try {
        await env.DB.prepare("INSERT INTO manipulation_diagnostics(day,trigger_minute,invoked_ms,outcome,detail) VALUES(?,?,?,?,?)")
          .bind(session.date,session.minute,invoked,d.error?"error":d.attempts.some(a=>a.failures||a.transportFailure)||Object.values(d).some(v=>v?.error)?"review":"ok",JSON.stringify(d)).run();
      } catch { console.warn("Diagnostic insert failed"); }
    }
  }
}};
