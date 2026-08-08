import assert from "node:assert/strict";
import test from "node:test";

import {
  validatePaperAnalytics,
} from "../db/paper-analytics-safety.ts";


function group(overrides = {}) {
  return {
    key: "OPEN",
    approvedOrders: 3,
    enteredTrades: 2,
    closedTrades: 2,
    noEntry: 1,
    wins: 1,
    losses: 1,
    breakeven: 0,
    targetExits: 1,
    stopExits: 1,
    timeExits: 0,
    winRatePct: 50,
    realizedPnl: 3,
    averagePnlPerTrade: 1.5,
    averageReturnPct: 1.2,
    expectancyPerTrade: 1.5,
    averageMfePct: 3.4,
    averageMaePct: -1.2,
    sampleLabel: "VERY SMALL SAMPLE",
    ...overrides,
  };
}


function analytics(overrides = {}) {
  return {
    totalOrders: 3,
    enteredTrades: 2,
    closedTrades: 2,
    openTrades: 0,
    noEntry: 1,
    realizedPnl: 3,
    winRatePct: 50,
    averageReturnPct: 1.2,
    expectancyPerTrade: 1.5,
    bySymbol: [group()],
    byEntryTime: [group({ key: "10:00-10:14 ET" })],
    byRewardRisk: [group({ key: "2.00-2.49" })],
    byImpulseAtr: [group({ key: "0.75-0.99 ATR" })],
    byPullbackVolume: [group({ key: "0.50-0.74" })],
    byConfirmationTime: [
      group({ key: "10:00-10:14 ET" }),
    ],
    simulationOnly: true,
    brokerSubmitted: false,
    ...overrides,
  };
}


test("accepts valid cumulative paper analytics", () => {
  assert.equal(
    validatePaperAnalytics(analytics()),
    true,
  );
});


test("allows missing analytics for legacy sessions", () => {
  assert.equal(
    validatePaperAnalytics(undefined),
    true,
  );
});


test("accepts zero-trade analytics", () => {
  assert.equal(
    validatePaperAnalytics(
      analytics({
        totalOrders: 0,
        enteredTrades: 0,
        closedTrades: 0,
        openTrades: 0,
        noEntry: 0,
        realizedPnl: 0,
        winRatePct: null,
        averageReturnPct: null,
        expectancyPerTrade: null,
        bySymbol: [],
        byEntryTime: [],
        byRewardRisk: [],
        byImpulseAtr: [],
        byPullbackVolume: [],
        byConfirmationTime: [],
      }),
    ),
    true,
  );
});


test("rejects broker-submitted analytics", () => {
  assert.equal(
    validatePaperAnalytics(
      analytics({ brokerSubmitted: true }),
    ),
    false,
  );
});


test("rejects non-simulation analytics", () => {
  assert.equal(
    validatePaperAnalytics(
      analytics({ simulationOnly: false }),
    ),
    false,
  );
});


test("rejects invalid win rate", () => {
  assert.equal(
    validatePaperAnalytics(
      analytics({ winRatePct: 101 }),
    ),
    false,
  );
});


test("rejects impossible group outcomes", () => {
  assert.equal(
    validatePaperAnalytics(
      analytics({
        bySymbol: [
          group({
            wins: 2,
            losses: 2,
          }),
        ],
      }),
    ),
    false,
  );
});


test("rejects malformed analytics group", () => {
  assert.equal(
    validatePaperAnalytics(
      analytics({
        byRewardRisk: [
          group({
            sampleLabel: "",
          }),
        ],
      }),
    ),
    false,
  );
});
