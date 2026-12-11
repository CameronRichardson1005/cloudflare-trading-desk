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
    return [s,groups.length===1 ? normalize(groups[0]) : []];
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

export async function publish(env,token,date,rows) {
  const sheetId=Number(date.replaceAll("-","")), title="Manipulation "+date;
  const url="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(env.GOOGLE_SPREADSHEET_ID);
  const auth={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  const values=[headers,...rows];
  const cells=values.map(row=>({values:row.map(v=>({userEnteredValue:{[typeof v==="number"?"numberValue":typeof v==="boolean"?"boolValue":"stringValue"]:v}}))}));
  try {
    await json(url+":batchUpdate",{method:"POST",headers:auth,body:JSON.stringify({requests:[
      {addSheet:{properties:{sheetId,title,gridProperties:{rowCount:10,columnCount:17}}}},
      {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:cells,fields:"userEnteredValue"}}
    ]})});
  } catch(error) {
    const range=encodeURIComponent("'"+title+"'!A1:Q8");
    const existing=await json(url+"/values/"+range+"?valueRenderOption=UNFORMATTED_VALUE",{headers:auth});
    if (JSON.stringify(existing.values)!==JSON.stringify(values)) throw error;
  }
}
