import { describe, expect, it } from "vitest";
import {
  formatGovernmentId,
  maskGovernmentId,
  simulateGovernmentIdNumber,
  simulateNewBorrowerProfile,
} from "../index";

describe("simulateNewBorrowerProfile", () => {
  it("returns a fixed, deterministic thin-file profile including bureau-detail and relationship fields", () => {
    expect(simulateNewBorrowerProfile()).toEqual({
      bureau: "Thin file",
      stable: true,
      sanctions: false,
      defaulted: false,
      bureauScore: 650,
      tradeLines: 1,
      utilisationPct: 0,
      delinquencies: 0,
      depositBalance: 5_000_000,
      monthlyInflows: 3_000_000,
      existingLoans: 0,
    })
  })

  it("is deterministic across calls, not a random draw", () => {
    expect(simulateNewBorrowerProfile()).toEqual(simulateNewBorrowerProfile())
  })
})

describe("simulateGovernmentIdNumber", () => {
  it("is deterministic for the same borrower id", () => {
    const id = "11111111-1111-1111-1111-111111111111"
    expect(simulateGovernmentIdNumber(id)).toBe(simulateGovernmentIdNumber(id))
  })

  it("differs for different borrower ids", () => {
    expect(
      simulateGovernmentIdNumber("11111111-1111-1111-1111-111111111111"),
    ).not.toBe(
      simulateGovernmentIdNumber("22222222-2222-2222-2222-222222222222"),
    )
  })

  it("is always exactly 12 digits", () => {
    const id = simulateGovernmentIdNumber(
      "33333333-3333-3333-3333-333333333333",
    )
    expect(id).toMatch(/^\d{12}$/)
  })
})

describe("formatGovernmentId / maskGovernmentId", () => {
  const raw = "123456789012"

  it("formats into three groups of 4", () => {
    expect(formatGovernmentId(raw)).toBe("1234 5678 9012")
  })

  it("masks every group but the last", () => {
    expect(maskGovernmentId(raw)).toBe("•••• •••• 9012")
  })
})
