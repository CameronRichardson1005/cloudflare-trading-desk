import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as engine from './engine.mjs';
const close=Date.parse("2026-12-16T14:45:00Z");
const code=fs.readFileSync(new URL('./worker.mjs',import.meta.url),'utf8').split('\n').slice(2).join('\n').split("export default")[0].replace("export function","function");
for(const [available,other,expected] of [[0,false,0],[4000,false,4100],[-1,false,200],[10000,false,13000],[10000,true,null],[Infinity,false,null]]){
 let now=close-60000,committed=null;
 const db={prepare:q=>({bind:()=>({first:async()=>{
 if(q.startsWith("UPDATE")){committed=now-close;return null}
 return {atr:JSON.stringify(engine.symbols.map(()=>2)),rows_json:other&&now>=close+6000?'[]':null}
 }})})};
 const history=async(_,span)=>{if(available===-1 && now===close)throw Error("HTTP 503");return Object.fromEntries(engine.symbols.map(s=>[s,now-close<available?[]:Array.from({length:span==="M1"?15:1},(_,i)=>({t:close-900000+i*60000,o:11,h:11,l:10,c:10,v:span==="M1"?1:15}))]));};
 const deps={...engine,history,googleToken:async()=>"fixture",ready:async()=>true,Date:class extends Date{static now(){return now}},setTimeout:(cb,ms)=>{now+=ms;cb()}};
 const run=Function(...Object.keys(deps),code+'\nreturn execute')(...Object.values(deps));
 const task=run(close-60000,{DB:db});
 if(available===Infinity)await assert.rejects(task,/incomplete/);else await task;
 assert.equal(committed,expected);
}
