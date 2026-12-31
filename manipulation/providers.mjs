import {createHash,createHmac,createSign,randomUUID} from "node:crypto";
import {headers,symbols,normalize} from "./engine.mjs";

async function json(url,options) {
  const response=await fetch(url,{...options,redirect:"error",signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error(new URL(url).hostname+" HTTP "+response.status);
  return response.json();
}

export async function history(env,timespan,count,window={}) {
  const host="api.webull.com", path="/market-data/stocks/bars/list";
  const body=JSON.stringify({symbols,category:"US_STOCK",timespan,count:String(count),...window});
  const signed={"x-app-key":env.WEBULL_APP_KEY,"x-timestamp":new Date().toISOString().split(".")[0]+"Z","x-signature-version":"1.0","x-signature-algorithm":"HMAC-SHA256","x-signature-nonce":randomUUID()};
  const parts=Object.entries({...signed,host}).sort(([a],[b])=>a<b?-1:1).map(([k,v])=>k+"="+v);
  const digest=createHash("sha256").update(body).digest("hex").toUpperCase();
  const canonical=encodeURIComponent([path,...parts,digest].join("&")).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
  const signature=createHmac("sha256",env.WEBULL_APP_SECRET+"&").update(canonical).digest("base64");
  const data=await json("https://"+host+path,{method:"POST",headers:{...signed,"x-version":"v3","x-signature":signature,"Content-Type":"application/json",...(env.WEBULL_ACCESS_TOKEN?{"x-access-token":env.WEBULL_ACCESS_TOKEN}:{})},body});
  return Object.fromEntries(symbols.map(s=>{
    const groups=data.result.filter(g=>g.symbol===s);
    try { return [s,groups.length===1 ? normalize(groups[0]) : []]; }
    catch(error) { error.barSymbol=s; throw error; }
  }));
}

export async function googleToken(env) {
  const credentials=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const now=Math.floor(Date.now()/1000), url="https://oauth2.googleapis.com/token";
  const encode=obj=>Buffer.from(JSON.stringify(obj)).toString("base64url");
  const claims={iss:credentials.client_email,scope:"https://www.googleapis.com/auth/spreadsheets",aud:url,iat:now,exp:now+3600};
  const jwt=encode({alg:"RS256",typ:"JWT"})+"."+encode(claims);
  const signature=createSign("RSA-SHA256").update(jwt).sign(credentials.private_key,"base64url");
  const result=await json(url,{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:jwt+"."+signature})});
  return result.access_token;
}

function layout(sheetId,values) {
  const rgb=hex=>({red:(hex>>16)/255,green:((hex>>8)&255)/255,blue:(hex&255)/255});
  const gridProperties={rowCount:10,columnCount:17,frozenRowCount:1,frozenColumnCount:2,hideGridlines:true};
  const rows=values.map((row,i)=>({values:row.map((v,j)=>{
    const invest=row[1]==="INVEST", warn=row[1]==="WARNING";
    let bg=i%2?0xffffff:0xf0f5fa, fg=0x253d54;
    if(!i){bg=j<2?0x102943:j<7?0x125967:j<14?0x254562:0x405271;fg=0xffffff;}
    else if(j===1){bg=warn?0xffe4ac:invest?0x087663:0xe1e9f2;fg=warn?0x803d00:invest?0xffffff:0x445a70;}
    else if(invest && j>=2 && j<=5){bg=j<4?0xe2f7ef:0xffefed;fg=j<4?0x00644e:0x983b38;}
    else if(j===10||j===11) fg=String(v).toLowerCase()==="true"?0x087663:0x68788b;
    const fmt={backgroundColor:rgb(bg),horizontalAlignment:"CENTER",verticalAlignment:"MIDDLE",wrapStrategy:"WRAP",
      textFormat:{fontFamily:"Roboto",fontSize:j===14?9:j===0&&i?12:10,bold:!i||j<2||(invest&&j<6),foregroundColor:rgb(fg)}};
    if(i&&j>=2&&j<=13&&j!==10&&j!==11) fmt.numberFormat={type:"NUMBER",pattern:j===6?'0.00"×"':j>=7&&j<=9?'0.00000':'"$"0.0000#'};
    return {userEnteredValue:{[typeof v==="number"?"numberValue":typeof v==="boolean"?"boolValue":"stringValue"]:v},userEnteredFormat:fmt};
  })}));
  const size=(dimension,startIndex,endIndex,pixelSize)=>({updateDimensionProperties:{range:{sheetId,dimension,startIndex,endIndex},properties:{pixelSize},fields:"pixelSize"}});
  const sizes=[size("ROWS",0,1,46),size("ROWS",1,8,40),...[88,118,105,110,125,120,110,120,106,126,92,104,118,118,305,175,125].map((w,j)=>size("COLUMNS",j,j+1,w))];
  return {rows,sizes,gridProperties,tabColor:rgb(0x087663)};
}

const marker=date=>"opening_"+date.replaceAll("-","");
const valueCells=values=>values.map(row=>({values:row.map(v=>({userEnteredValue:{[typeof v==="number"?"numberValue":typeof v==="boolean"?"boolValue":"stringValue"]:v}}))}));

export async function prepare(env,token,date) {
  const sheetId=Number(date.replaceAll("-","")),title="Manipulation "+date;
  const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(env.GOOGLE_SPREADSHEET_ID);
  const auth={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  const requests=[
    {duplicateSheet:{sourceSheetId:810045,newSheetId:sheetId,newSheetName:title,insertSheetIndex:0}},
    {updateSheetProperties:{properties:{sheetId,hidden:false},fields:"hidden"}},
    {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:valueCells([headers]),fields:"userEnteredValue"}}
  ];
  await json(url+":batchUpdate",{method:"POST",headers:auth,body:JSON.stringify({requests})});
}

export async function ready(env,token,date) {
  const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(env.GOOGLE_SPREADSHEET_ID);
  const range=encodeURIComponent("'Manipulation "+date+"'!A:Q");
  const res=await json(url+"/values/"+range+"?valueRenderOption=FORMULA",{headers:{Authorization:"Bearer "+token}});
  return JSON.stringify(res.values)===JSON.stringify([headers]);
}

export async function publish(env,token,date,rows,prepared=false) {
  const sheetId=Number(date.replaceAll("-","")), title="Manipulation "+date;
  const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(env.GOOGLE_SPREADSHEET_ID);
  const auth={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  const values=[headers,...rows];
  // Duplicate only the blank, preformatted layout. Atomic creation still
  // fails on an existing date, so retries cannot replace historical data.
  const start={sheetId,rowIndex:0,columnIndex:0};
  const cellsOnly=valueCells(values);
  // The dated marker can be created only once. Append never replaces existing rows.
  const requests=prepared ? [
    {addNamedRange:{namedRange:{namedRangeId:marker(date),name:marker(date),range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}},
    {appendCells:{sheetId,rows:cellsOnly.slice(1),fields:"userEnteredValue"}}
  ] : [
    {duplicateSheet:{sourceSheetId:810045,newSheetId:sheetId,newSheetName:title,insertSheetIndex:0}},
    {updateSheetProperties:{properties:{sheetId,hidden:false},fields:"hidden"}},
    {updateCells:{start,rows:cellsOnly,fields:"userEnteredValue"}}
  ];
  try {
    await json(url+":batchUpdate",{method:"POST",headers:auth,body:JSON.stringify({requests})});
    return;
  } catch (error) {
    // Missing layout or duplicate date: the atomic add below is safe.
    // Reconcile uncertain responses before any later scheduled retry.
    if (error.message !== "sheets.googleapis.com HTTP 400") {
      const range=encodeURIComponent("'"+title+"'!A1:Q8");
      const existing=await json(url+"/values/"+range+"?valueRenderOption=UNFORMATTED_VALUE",{headers:auth});
      if (JSON.stringify(existing.values)!==JSON.stringify(values)) throw error;
      return;
    }
  }
  const {rows:cells,sizes,gridProperties,tabColor}=layout(sheetId,values);
  try {
    await json(url+":batchUpdate",{method:"POST",headers:auth,body:JSON.stringify({requests:[
      {addSheet:{properties:{sheetId,title,index:0,gridProperties,tabColor}}},
      {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:cells,fields:"userEnteredValue,userEnteredFormat"}},...sizes
    ]})});
  } catch(error) {
    const range=encodeURIComponent("'"+title+"'!A1:Q8");
    const existing=await json(url+"/values/"+range+"?valueRenderOption=UNFORMATTED_VALUE",{headers:auth});
    if (JSON.stringify(existing.values)!==JSON.stringify(values)) throw error;
  }
}
