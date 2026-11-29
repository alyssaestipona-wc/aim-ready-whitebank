import { describe, expect, it } from "vitest"
import { BANK_STATEMENT_ANALYSIS_MODE, BORROWER_PROFILE_MODE, DECISION_MODE, type AdapterMode } from "../index"

const VALID_MODES: AdapterMode[] = ["simulated", "sandbox", "live"]

describe("adapter conformance", () => {
  it.each([
    ["simulateNewBorrowerProfile", BORROWER_PROFILE_MODE],
    ["simulateDecision", DECISION_MODE],
    ["simulateBankStatementAnalysis", BANK_STATEMENT_ANALYSIS_MODE],
  ])("%s declares a valid AdapterMode", (_name, mode) => {
    expect(VALID_MODES).toContain(mode)
  })

  it.each([
    ["simulateNewBorrowerProfile", BORROWER_PROFILE_MODE],
    ["simulateDecision", DECISION_MODE],
    ["simulateBankStatementAnalysis", BANK_STATEMENT_ANALYSIS_MODE],
  ])("%s currently reads 'simulated' - no real provider exists yet", (_name, mode) => {
    expect(mode).toBe("simulated")
  })
})
