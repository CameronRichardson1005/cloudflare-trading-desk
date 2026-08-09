import assert from "node:assert/strict";
import test from "node:test";

import {
  validatePaperEvaluation,
} from "../db/paper-evaluation-safety.ts";


function finding(overrides = {}) {
  return {
    dimension: "SYMBOL",
    key: "OPEN",
    closedTrades: 5,
    winRatePct: 60,
    expectancyPerTrade: 2.5,
    averageReturnPct: 1.4,
    realizedPnl: 12.5,
    sampleLabel: "SMALL SAMPLE",
    ...overrides,
  };
}


function evaluation(overrides = {}) {
  return {
    totalOrders: 15,
    closedTrades: 10,
    evidenceStatus: "EARLY",
    evidenceMessage:
      "Fewer than 20 closed trades are available.",
    parameterChangesAllowed: false,
    strongestCohort: finding(),
    weakestCohort: finding({
      dimension: "REWARD/RISK",
      key: "<1.50",
      expectancyPerTrade: -1.0,
      averageReturnPct: -0.8,
      realizedPnl: -5.0,
    }),
    simulationOnly: true,
    brokerSubmitted: false,
    ...overrides,
  };
}


test("accepts valid paper evaluation", () => {
  assert.equal(
    validatePaperEvaluation(evaluation()),
    true,
  );
});


test("allows missing evaluation for legacy sessions", () => {
  assert.equal(
    validatePaperEvaluation(undefined),
    true,
  );
});


test("accepts no-data evaluation without rankings", () => {
  assert.equal(
    validatePaperEvaluation(
      evaluation({
        totalOrders: 0,
        closedTrades: 0,
        evidenceStatus: "NO DATA",
        strongestCohort: null,
        weakestCohort: null,
      }),
    ),
    true,
  );
});


test("rejects rankings before five closed trades", () => {
  assert.equal(
    validatePaperEvaluation(
      evaluation({
        totalOrders: 4,
        closedTrades: 4,
        evidenceStatus: "VERY EARLY",
      }),
    ),
    false,
  );
});


test("rejects parameter changes allowed", () => {
  assert.equal(
    validatePaperEvaluation(
      evaluation({
        parameterChangesAllowed: true,
      }),
    ),
    false,
  );
});


test("rejects incorrect evidence status", () => {
  assert.equal(
    validatePaperEvaluation(
      evaluation({
        closedTrades: 10,
        evidenceStatus: "REVIEWABLE",
      }),
    ),
    false,
  );
});


test("rejects broker-submitted evaluation", () => {
  assert.equal(
    validatePaperEvaluation(
      evaluation({
        brokerSubmitted: true,
      }),
    ),
    false,
  );
});


test("rejects malformed finding", () => {
  assert.equal(
    validatePaperEvaluation(
      evaluation({
        strongestCohort: finding({
          closedTrades: 3,
        }),
      }),
    ),
    false,
  );
});
