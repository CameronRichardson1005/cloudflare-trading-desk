function validNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function nonNegativeInteger(value: unknown): boolean {
  return Number.isInteger(value) && Number(value) >= 0;
}

function optionalFiniteNumber(value: unknown): boolean {
  return value === null || validNumber(value);
}

function validatePaperAnalyticsGroup(
  value: unknown,
): boolean {
  if (!value || typeof value !== "object") return false;

  const group = value as Record<string, unknown>;

  if (
    typeof group.key !== "string" ||
    group.key.length === 0 ||
    !nonNegativeInteger(group.approvedOrders) ||
    !nonNegativeInteger(group.enteredTrades) ||
    !nonNegativeInteger(group.closedTrades) ||
    !nonNegativeInteger(group.noEntry) ||
    !nonNegativeInteger(group.wins) ||
    !nonNegativeInteger(group.losses) ||
    !nonNegativeInteger(group.breakeven) ||
    !nonNegativeInteger(group.targetExits) ||
    !nonNegativeInteger(group.stopExits) ||
    !nonNegativeInteger(group.timeExits) ||
    !optionalFiniteNumber(group.winRatePct) ||
    !validNumber(group.realizedPnl) ||
    !optionalFiniteNumber(group.averagePnlPerTrade) ||
    !optionalFiniteNumber(group.averageReturnPct) ||
    !optionalFiniteNumber(group.expectancyPerTrade) ||
    !optionalFiniteNumber(group.averageMfePct) ||
    !optionalFiniteNumber(group.averageMaePct) ||
    typeof group.sampleLabel !== "string" ||
    group.sampleLabel.length === 0
  ) {
    return false;
  }

  if (
    group.winRatePct !== null &&
    (
      Number(group.winRatePct) < 0 ||
      Number(group.winRatePct) > 100
    )
  ) {
    return false;
  }

  if (
    Number(group.enteredTrades) >
      Number(group.approvedOrders) ||
    Number(group.closedTrades) >
      Number(group.enteredTrades) ||
    Number(group.noEntry) >
      Number(group.approvedOrders) ||
    (
      Number(group.wins) +
      Number(group.losses) +
      Number(group.breakeven)
    ) !== Number(group.closedTrades) ||
    (
      Number(group.targetExits) +
      Number(group.stopExits) +
      Number(group.timeExits)
    ) !== Number(group.closedTrades)
  ) {
    return false;
  }

  return true;
}

function validGroups(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length <= 500 &&
    value.every(validatePaperAnalyticsGroup)
  );
}

export function validatePaperAnalytics(
  value: unknown,
): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== "object") return false;

  const report = value as Record<string, unknown>;

  if (
    !nonNegativeInteger(report.totalOrders) ||
    !nonNegativeInteger(report.enteredTrades) ||
    !nonNegativeInteger(report.closedTrades) ||
    !nonNegativeInteger(report.openTrades) ||
    !nonNegativeInteger(report.noEntry) ||
    !validNumber(report.realizedPnl) ||
    !optionalFiniteNumber(report.winRatePct) ||
    !optionalFiniteNumber(report.averageReturnPct) ||
    !optionalFiniteNumber(report.expectancyPerTrade) ||
    !validGroups(report.bySymbol) ||
    !validGroups(report.byEntryTime) ||
    !validGroups(report.byRewardRisk) ||
    !validGroups(report.byImpulseAtr) ||
    !validGroups(report.byPullbackVolume) ||
    !validGroups(report.byConfirmationTime) ||
    report.simulationOnly !== true ||
    report.brokerSubmitted !== false
  ) {
    return false;
  }

  if (
    report.winRatePct !== null &&
    (
      Number(report.winRatePct) < 0 ||
      Number(report.winRatePct) > 100
    )
  ) {
    return false;
  }

  if (
    Number(report.enteredTrades) >
      Number(report.totalOrders) ||
    Number(report.closedTrades) >
      Number(report.enteredTrades) ||
    (
      Number(report.openTrades) +
      Number(report.closedTrades)
    ) > Number(report.enteredTrades) ||
    Number(report.noEntry) >
      Number(report.totalOrders)
  ) {
    return false;
  }

  return true;
}
