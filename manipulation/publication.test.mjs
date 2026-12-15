import assert from "node:assert/strict";
import test from "node:test";
import {publish} from "./providers.mjs";
import {symbols,headers,evaluate} from "./engine.mjs";

test("lost Sheets acknowledgement reconciles the exact committed rows; conflicting rows are preserved",async()=>{
  const day="2026-12-10";
  const rows=symbols.map(s=>evaluate(s,{o:11,h:11,l:10,c:10},2,"09:45 ET",day));
  let existing, writes=0;
  globalThis.fetch=async(url,options)=>{
    if(options.method==="POST"){
      writes++;
      const requests=JSON.parse(options.body).requests;
      if(requests[0].duplicateSheet){
        assert.equal(requests[0].duplicateSheet.newSheetName,"Manipulation "+day);
        assert.equal(requests[1].updateSheetProperties.properties.hidden,false);
        assert.equal(requests[2].updateCells.fields,"userEnteredValue");
        writes--;
        return new Response("missing layout",{status:400});
      }
      const [create,update]=requests;
      assert.equal(create.addSheet.properties.title,"Manipulation "+day);
      assert.equal(create.addSheet.properties.sheetId,update.updateCells.start.sheetId);
      if(existing) return new Response("duplicate",{status:400});
      existing=update.updateCells.rows.map(r=>r.values.map(c=>Object.values(c.userEnteredValue)[0]));
      throw Error("connection lost after commit");
    }
    return Response.json({values:existing});
  };
  const env={GOOGLE_SPREADSHEET_ID:"fixture"};
  await publish(env,"fixture",day,rows);
  await publish(env,"fixture",day,rows);
  assert.deepEqual(existing,[headers,...rows]);
  existing[1][0]="manual historical record";
  await assert.rejects(publish(env,"fixture",day,rows));
  assert.equal(existing[1][0],"manual historical record");
  assert.equal(writes,3);
});

test("layout publishes all values in a single request",async()=>{
  const day="2026-12-15";
  const rows=symbols.map(s=>evaluate(s,{o:11,h:11,l:10,c:10},2,"09:45 ET",day));
  let calls=0, batch;
  globalThis.fetch=async(url,options)=>{
    calls++;
    batch=JSON.parse(options.body).requests;
    return Response.json({});
  };
  await publish({GOOGLE_SPREADSHEET_ID:"fixture"},"fixture",day,rows);
  assert.equal(calls,1);
  assert.equal(batch[0].duplicateSheet.newSheetId,20261215);
  assert.deepEqual(batch[2].updateCells.rows.map(r=>r.values.map(c=>Object.values(c.userEnteredValue)[0])),[headers,...rows]);
});

test("prepared tab creates a unique marker and appends seven rows without overwrites",async()=>{
  const {prepare,ready}=await import("./providers.mjs");
  const env={GOOGLE_SPREADSHEET_ID:"fixture"}, day="2026-12-16";
  const rows=symbols.map(s=>evaluate(s,{o:11,h:11,l:10,c:10},2,"09:45 ET",day));
  let data=[], marker, writes=0;
  globalThis.fetch=async(url,opts)=>{
    if(opts.method!=="POST") return Response.json({values:data});
    const req=JSON.parse(opts.body).requests;
    if(req[0].duplicateSheet){
      marker=null;
      data=[req[2].updateCells.rows[0].values.map(c=>c.userEnteredValue.stringValue)];
    } else if(!marker && req[0].addNamedRange?.namedRange.namedRangeId==="opening_20261216"){
      marker=true;
      data.push(...req[1].appendCells.rows.map(r=>r.values.map(c=>Object.values(c.userEnteredValue)[0])));
      writes++;
    } else return new Response("conflict",{status:400});
    return Response.json({});
  };
  await prepare(env,"fixture",day);
  assert.equal(await ready(env,"fixture",day),true);
  await Promise.all([publish(env,"fixture",day,rows,true),publish(env,"fixture",day,rows,true)]);
  assert.deepEqual(data,[headers,...rows]);
  assert.equal(writes,1);
  assert.equal(await ready(env,"fixture",day),false);
  data[1][0]="manual";
  await assert.rejects(publish(env,"fixture",day,rows,true));
  assert.equal(data[1][0],"manual");
});
