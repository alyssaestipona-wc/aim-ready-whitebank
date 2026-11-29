"use client"

import { BarChart, PageHeader, StatusPill, StaticTable } from "@aim-ready/ui"
import type { DecisioningStatusResponse } from "@aim-ready/contracts"
import * as React from "react"

import { Kpi, KpiGrid, Note, Section } from "@/components/bits"
import { useConsole } from "@/components/use-console"
import { decisionStats, MODEL_VERSION, products } from "@/mock"
import { getDecisioningStatus } from "@/mock/actions/tenant-config"

/**
 * DEC-7: the kill-switch/bureau-down banner and the "Mode" column below
 * read the real tenant-config state (apps/api), not the simulated store -
 * these are the two conditions DEC-7's AC requires be visible here, and
 * they're exactly what apps/admin's real Decisioning controls screen can
 * actually change. Everything else on this dashboard (volume/mix/override
 * stats, per-product automation mode) stays illustrative sample data -
 * there's no real equivalent data source for it in this build.
 */
export default function DecisioningDashboard() {
  const ctx = useConsole()
  const [real, setReal] = React.useState<DecisioningStatusResponse | null>(null)

  React.useEffect(() => {
    let cancelled = false
    getDecisioningStatus().then((res) => {
      if (!cancelled && res.ok) setReal(res.data)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (!ctx) return null
  const { s } = ctx
  const st = decisionStats(s)
  const C = s.cfg
  const P = products(s)
  const killSwitch = real?.killSwitch ?? false
  const bureauDown = real?.bureauDown ?? false
  return (
    <>
      <PageHeader eyebrow="Reports" title="Decisioning dashboard" description="Straight-through rate, decision mix and overrides per product. Shows automation mode next to the mix, so a mode change explains a shift." />
      {(killSwitch || bureauDown) && (
        <Note tone="warn">
          <b>{killSwitch ? "Kill switch is on." : "Credit bureau unavailable."}</b> Every new application is going to manual review, which is why referrals are up.
        </Note>
      )}
      <p className="text-xs text-muted-foreground">Illustrative sample data — no real volume/override tracking exists yet (only the kill-switch/bureau-down state above is real).</p>
      <KpiGrid>
        <Kpi label="Straight-through rate" value="64%" sub="30 days · target 60%+" />
        <Kpi label="Override rate" value="7.8%" sub="of referred cases" />
        <Kpi label="Auto-approved, 30+ DPD" value="0.9%" sub="within the 2% risk appetite" />
        <Kpi label="Decisions today" value="1,642" sub={`bank-wide · ${st.n} in this demo`} />
      </KpiGrid>
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <Section title="Decision mix, 30 days" tag="Illustrative sample data">
          <BarChart
            label="Decision mix"
            max={100}
            data={[
              { label: "Auto-approve", value: 58, display: "58%" },
              { label: "Refer", value: 34, display: "34%" },
              { label: "Auto-decline", value: 8, display: "8%" },
            ]}
          />
        </Section>
        <Section title="Top referral triggers" tag="Illustrative sample data">
          <BarChart
            label="Top referral triggers"
            max={41}
            data={[
              { label: "Score in referral band", value: 41, display: "41%" },
              { label: "Thin bureau file", value: 23, display: "23%" },
              { label: "Amount above limit", value: 17, display: "17%" },
              { label: "Debt-to-income above cap", value: 12, display: "12%" },
              { label: "Income mismatch", value: 7, display: "7%" },
            ]}
          />
        </Section>
      </div>
      <Section title="Automation by product" tag="Mode is real · Straight-through/Mix are illustrative sample data" flush className="mt-3.5">
        <StaticTable
          head={["Product", "Mode", "Model", "Straight-through", "Mix (approve / refer / decline)"]}
          rows={(["PL", "SL"] as const).map((k) => {
            const m = C.automation[k]
            const label = killSwitch ? "Kill switch on" : bureauDown ? "Bureau down: manual" : m === "live" ? "Live" : m === "shadow" ? "Shadow mode" : "Off"
            return [
              P[k].name,
              <StatusPill key="m" tone={killSwitch || bureauDown ? "bad" : m === "live" ? "ok" : "warn"}>{label}</StatusPill>,
              <span key="mo" className="mono">{MODEL_VERSION}</span>,
              k === "PL" ? "61%" : "72%",
              k === "PL" ? "55 / 36 / 9" : "64 / 30 / 6",
            ]
          })}
        />
      </Section>
    </>
  )
}
