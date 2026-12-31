export const symbols = ["BBAI","OPEN","SOUN","SOFI","RIVN","PLTR","PATH"];
export const headers = ["Ticker","Signal","Entry","Take Profit","Adjusted Stop","Trading Stop","Reward/Risk","Candle Range","Daily ATR","ATR Threshold","Liquidity","Red Candle","Opening High","Opening Low","Reason","Updated ET","Session Date"];

export function normalize(group) {
  if (!Array.isArray(group?.result)) throw Error("Missing Webull bars");
  const bars = new Map();
  for (const raw of group.result) {
    const t = Date.parse(raw.time);
    const [o,h,l,c,v] = [raw.open,raw.high,raw.low,raw.close,raw.volume ?? 0].map(Number);
    if (![t,o,h,l,c,v].every(Number.isFinite) || l <= 0 || Math.min(o,c)<l || Math.max(o,c)>h || v<0)
      throw Error("Invalid Webull bar");
    const bar = {t,o,h,l,c,v};
    if (bars.has(t) && JSON.stringify(bars.get(t)) !== JSON.stringify(bar)) throw Error("Conflicting Webull bars");
    bars.set(t,bar);
  }
  return [...bars.values()].sort((a,b)=>a.t-b.t);
}

export function atr(bars,date) {
  const end = Date.parse(date);
  const prior = bars.filter(b=>b.t >= end-181*86400000 && b.t<end);
  if (prior.length < 15) throw Error("ATR unavailable");
  const ranges = prior.slice(1).map((b,i)=>Math.max(b.h-b.l,Math.abs(b.h-prior[i].c),Math.abs(b.l-prior[i].c)));
  return ranges.slice(14).reduce((a,r)=>(13*a+r)/14,ranges.slice(0,14).reduce((a,b)=>a+b,0)/14);
}

export function opening(minutes,native,start,detail={}) {
  const bars = minutes.filter(b=>b.t>=start && b.t<start+900000);
  if (bars.length!==15 || bars.some((b,i)=>b.t!==start+60000*i)) {
    detail.missingMinutes=Array.from({length:15},(_,i)=>i).filter(i=>!bars.some(b=>b.t===start+i*60000));
    throw Error("Incomplete opening window");
  }
  const bar = native.find(b=>b.t===start);
  const aggregate = {o:bars[0].o,h:Math.max(...bars.map(b=>b.h)),l:Math.min(...bars.map(b=>b.l)),c:bars[14].c,v:bars.reduce((v,b)=>v+b.v,0)};
  if (!bar) detail.missingM15=true;
  else detail.fields=Object.keys(aggregate).filter(k=>Math.abs(bar[k]-aggregate[k])>0.000001);
  if (!bar || detail.fields.length) throw Error("Opening candle mismatch");
  return bar;
}

export function evaluate(symbol,bar,dailyAtr,updated,date) {
  const {o,h,l,c} = bar;
  const range=h-l, threshold=dailyAtr*0.25;
  const liquid=range>threshold || threshold-range<=0.005, red=o>c;
  const target=l+range*0.382;
  let stop=l-(target-l)/2;
  if (l-0.05<stop) stop-=0.05;
  const tradingStop=stop-0.05;
  const levels=liquid && red ? [l,target,stop,tradingStop,(target-l)/(l-tradingStop)] : Array(5).fill("");
  const reason=[!liquid && "ATR THRESHOLD NOT MET",!red && "OPENING CANDLE NOT RED"].filter(Boolean).join("; ");
  return [symbol,liquid && red?"INVEST":"NO INVEST",...levels,range,dailyAtr,threshold,liquid,red,h,l,reason,updated,date];
}
