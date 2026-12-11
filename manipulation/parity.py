"""Compare signal and price fields to the installed original Python strategy."""
import json
import os
import random
import subprocess
import sys
from pathlib import Path

os.environ["MARKET_DATA_PROVIDER"] = "webull"
sys.path.insert(0, str(Path(sys.argv[1]).expanduser()))
from trading_bot.models import Stock
from trading_bot.strategy import ManipulationStrategy
from trading_bot.indicators import calculate_wilder_atr

rng = random.Random(20261210)
cases = []
for width in [0.244999, 0.245, 0.245001, 0.25, 0.26, 0.27] + [rng.random()*10 for _ in range(1000)]:
    low = rng.choice([1, 10, 123.25])
    high = low + width
    for open_, close in [(high, low), (low, high), (low, low)]:
        bar = dict(o=open_, h=high, l=low, c=close)
        stock = ManipulationStrategy().evaluate(Stock(symbol="OPEN"), bar, 1.0)
        levels = [stock.limit_buy, stock.limit_sell, stock.stop_loss, stock.trading_stop_loss,
                  (stock.limit_sell-low)/(low-stock.trading_stop_loss)] if stock.signal == "INVEST" else [""]*5
        cases.append([bar, [stock.signal, *levels, stock.candle_range, stock.atr, stock.atr_threshold,
                            stock.is_manipulation, stock.is_red]])
bars = [dict(t=1704067200000+i*86400000,h=30+rng.random(),l=28+rng.random(),c=29+rng.random()) for i in range(80)]
js = """
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {evaluate,atr} from './engine.mjs';
import {clock} from './worker.mjs';
const {cases,bars,expected}=JSON.parse(readFileSync(0,'utf8'));
for (const [bar,row] of cases) assert.deepEqual(evaluate('OPEN',bar,1,'','').slice(1,12),row);
assert.ok(Math.abs(atr(bars,'2024-04-01')-expected)<1e-13);
for(const stamp of ['2027-01-05T14:45Z','2027-06-01T13:45Z','2027-12-31T14:45Z'])
  assert.equal(clock(Date.parse(stamp)).minute,45);
assert.equal(clock(Date.parse('2026-12-25T14:45Z')),undefined);
console.log(cases.length+' strategy comparisons passed; ATR, DST and holiday checks passed');
"""
subprocess.run(["node", "--input-type=module", "-e", js], cwd=Path(__file__).parent,
               input=json.dumps(dict(cases=cases,bars=bars,expected=calculate_wilder_atr(bars))), text=True, check=True)
