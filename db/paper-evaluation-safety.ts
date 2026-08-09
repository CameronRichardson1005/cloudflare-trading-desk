function validNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function nonNegativeInteger(value: unknown): boolean {
  return Number.isInteger(value) && Number(value) >= 0;
}

function optionalFiniteNumber(value: unknown): boolean {
  return value === null || validNumber(value);
}

const EVIDENCE_STATUSES = new Set([
  "NO DATA",
  "VERY EARLY",
  "EARLY",
  "DEVELOPING",
  "REVIEWABLE",
]);

const SAMPLE_LABELS = new Set([
  "NO CLOSED SAMPLE",
  "VERY SMALL SAMPLE",
  "SMALL SAMPLE",
  "DEVELOPING SAMPLE",
  "LARGER SAMPLE",
]);

function expectedEvidenceStatus(
  closedTrades: number,
): string {
  if (closedTrades === 0) return "NO DATA";
  if (closedTrades < 5) return "VERY EARLY";
  if (closedTrades < 20) return "EARLY";
  if (closedTrades < 50) return "DEVELOPING";
  return "REVIEWABLE";
}

function validateFinding(value: unknown): boolean {
  if (value === null) return true;
  if (!value || typeof value !== "object") return false;

  const finding = value as Record<string, unknown>;

  return (
    typeof finding.dimension === "string" &&
    finding.dimension.length > 0 &&
    typeof finding.key === "string" &&
    finding.key.length > 0 &&
    nonNegativeInteger(finding.closedTrades) &&
    Number(finding.closedTrades) >= 5 &&
    optionalFiniteNumber(finding.winRatePct) &&
    (
      finding.winRatePct === null ||
      (
        Number(finding.winRatePct) >= 0 &&
        Number(finding.winRatePct) <= 100
      )
    ) &&
    optionalFiniteNumber(
      finding.expectancyPerTrade,
    ) &&
    optionalFiniteNumber(
      finding.averageReturnPct,
    ) &&
    validNumber(finding.realizedPnl) &&
    typeof finding.sampleLabel === "string" &&
    SAMPLE_LABELS.has(
      String(finding.sampleLabel),
    )
  );
}

export function validatePaperEvaluation(
  value: unknown,
): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== "object") return false;

  const evaluation = value as Record<string, unknown>;

  if (
    !nonNegativeInteger(evaluation.totalOrders) ||
    !nonNegativeInteger(evaluation.closedTrades) ||
    Number(evaluation.closedTrades) >
      Number(evaluation.totalOrders) ||
    typeof evaluation.evidenceStatus !== "string" ||
    !EVIDENCE_STATUSES.has(
      evaluation.evidenceStatus,
    ) ||
    typeof evaluation.evidenceMessage !== "string" ||
    evaluation.evidenceMessage.length === 0 ||
    evaluation.parameterChangesAllowed !== false ||
    !validateFinding(evaluation.strongestCohort) ||
    !validateFinding(evaluation.weakestCohort) ||
    evaluation.simulationOnly !== true ||
    evaluation.brokerSubmitted !== false
  ) {
    return false;
  }

  if (
    evaluation.evidenceStatus !==
    expectedEvidenceStatus(
      Number(evaluation.closedTrades),
    )
  ) {
    return false;
  }

  if (
    Number(evaluation.closedTrades) < 5 &&
    (
      evaluation.strongestCohort !== null ||
      evaluation.weakestCohort !== null
    )
  ) {
    return false;
  }

  return true;
}
