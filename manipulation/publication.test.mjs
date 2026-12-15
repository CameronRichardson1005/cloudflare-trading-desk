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
