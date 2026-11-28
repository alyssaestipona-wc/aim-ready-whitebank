import { describe, expect, it } from "vitest"
import { simulateBankStatementAnalysis, toCentavos } from "../index"

describe("simulateBankStatementAnalysis", () => {
  it("applies the simulated verification ratios deterministically", () => {
    const result = simulateBankStatementAnalysis(toCentavos(68000), toCentavos(7500), toCentavos(150000))
    expect(result.estimatedMonthlySalaryCredit).toBe(Math.round(toCentavos(68000) * 0.92))
    expect(result.recurringObligations).toBe(Math.round(toCentavos(7500) * 1.05))
    expect(result.monthsOfCoverage).toBe(3)
    expect(result.returnedItemsCount).toBe(0)
    expect(result.averageDailyBalance).toBe(Math.round(result.estimatedMonthlySalaryCredit * 0.4))
  })

  it("is a pure function of its inputs - same inputs, same output", () => {
    const a = simulateBankStatementAnalysis(toCentavos(68000), toCentavos(7500), toCentavos(150000))
    const b = simulateBankStatementAnalysis(toCentavos(68000), toCentavos(7500), toCentavos(150000))
    expect(a).toEqual(b)
  })

  it("never recommends more than the originally requested amount", () => {
    // A very high declared income would otherwise push the affordance-based
    // recommendation well past what was actually requested.
    const result = simulateBankStatementAnalysis(toCentavos(500000), toCentavos(0), toCentavos(150000))
    expect(result.recommendedAmount).toBe(toCentavos(150000))
  })

  it("recommends less than requested when verified income is the binding constraint", () => {
    const result = simulateBankStatementAnalysis(toCentavos(10000), toCentavos(1000), toCentavos(150000))
    expect(result.recommendedAmount).toBeLessThan(toCentavos(150000))
    expect(result.recommendedAmount).toBe(Math.round(result.estimatedMonthlySalaryCredit * 3))
  })
})
