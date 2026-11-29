"use client"

import { Button, Card, Checkbox, ConfirmDialog, MoneyInput, PageHeader } from "@aim-ready/ui"
import { formatPeso, fromCentavos, toCentavos } from "@aim-ready/core"
import type { TenantConfigResponse } from "@aim-ready/contracts"
import * as React from "react"

import { getTenantConfig, updateTenantConfig } from "@/mock/actions/tenant-config"

const GRADES = ["A", "B", "C", "D", "E"] as const
type Grade = (typeof GRADES)[number]

/**
 * Real decisioning controls from apps/api (decisioning-recommendation-and-
 * overrides) - the kill switch and bureau-down flag, both previously
 * hardcoded `false` constants with no way to toggle them. The first real
 * (non-simulated) admin-console screen beyond sign-in, kept separate from
 * the existing simulated /config/decisioning screen.
 */
export default function DecisioningControlsPage() {
  const [data, setData] = React.useState<TenantConfigResponse | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [confirming, setConfirming] = React.useState<
    "killSwitch" | "bureauDown" | "coreBankingDown" | "authority" | null
  >(null)
  const [limitPesos, setLimitPesos] = React.useState<number | null>(null)
  const [grades, setGrades] = React.useState<Grade[]>([])

  React.useEffect(() => {
    let cancelled = false
    getTenantConfig().then((res) => {
      if (cancelled) return
      if (res.ok) {
        setData(res.data)
        setLimitPesos(fromCentavos(res.data.approverAmountLimit))
        setGrades(res.data.approverGrades)
      } else {
        setError(res.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  /** Returns an error message on failure, for `ConfirmDialog` to show inline - nothing on success. */
  async function toggle(
    flag: "killSwitch" | "bureauDown" | "coreBankingDown",
  ): Promise<string | undefined> {
    if (!data) return undefined
    const res = await updateTenantConfig({ [flag]: !data[flag] })
    if (!res.ok) return res.error
    setData(res.data)
    return undefined
  }

  function toggleGrade(grade: Grade) {
    setGrades((gs) => (gs.includes(grade) ? gs.filter((g) => g !== grade) : [...gs, grade]))
  }

  async function saveAuthority(): Promise<string | undefined> {
    if (limitPesos === null || limitPesos <= 0) return "Enter an amount limit."
    if (grades.length === 0) return "Choose at least one grade."
    const res = await updateTenantConfig({
      approverAmountLimit: toCentavos(limitPesos),
      approverGrades: grades,
    })
    if (!res.ok) return res.error
    setData(res.data)
    return undefined
  }

  if (error) return <p role="alert">{error}</p>
  if (!data) return <p>Loading…</p>

  return (
    <>
      <PageHeader
        eyebrow="Decisioning"
        title="Decisioning controls"
        description="The kill switch and bureau-down flag take effect on the next new application; applications already decided are unaffected."
      />
      <Card>
        <h2>Kill switch</h2>
        <p>{data.killSwitch ? "On — every new application is routed to manual review." : "Off — automation runs normally."}</p>
        <Button onClick={() => setConfirming("killSwitch")}>
          {data.killSwitch ? "Turn off" : "Turn on"}
        </Button>
      </Card>
      <Card>
        <h2>Bureau down</h2>
        <p>{data.bureauDown ? "On — every new application is routed to manual review as a bureau outage." : "Off — the credit bureau is treated as available."}</p>
        <Button onClick={() => setConfirming("bureauDown")}>
          {data.bureauDown ? "Turn off" : "Turn on"}
        </Button>
      </Card>
      <Card>
        <h2>Core banking down</h2>
        <p>{data.coreBankingDown ? "On — every booking check fails with a simulated core-banking outage." : "Off — core banking is treated as available."}</p>
        <Button onClick={() => setConfirming("coreBankingDown")}>
          {data.coreBankingDown ? "Turn off" : "Turn on"}
        </Button>
      </Card>
      <Card>
        <h2>Delegated authority</h2>
        <p>
          An approver may decide up to {formatPeso(data.approverAmountLimit)}, grades {data.approverGrades.join("–")}. Above this, route to credit committee.
        </p>
        <label htmlFor="approver-amount-limit">Amount limit</label>
        <MoneyInput id="approver-amount-limit" value={limitPesos} onValueChange={setLimitPesos} />
        <fieldset>
          <legend>Allowed grades</legend>
          {GRADES.map((g) => (
            <label key={g} htmlFor={`grade-${g}`}>
              <Checkbox id={`grade-${g}`} checked={grades.includes(g)} onCheckedChange={() => toggleGrade(g)} />
              {g}
            </label>
          ))}
        </fieldset>
        <Button onClick={() => setConfirming("authority")}>Save</Button>
      </Card>
      <ConfirmDialog
        open={confirming === "killSwitch"}
        onOpenChange={(open) => setConfirming(open ? "killSwitch" : null)}
        title={`${data.killSwitch ? "Turn off" : "Turn on"} the kill switch?`}
        description={data.killSwitch ? "Automation resumes normally for every new application." : "Every new application, across every product, is routed to manual review until this is turned off again."}
        okLabel={data.killSwitch ? "Turn off" : "Turn on"}
        danger={!data.killSwitch}
        onConfirm={() => toggle("killSwitch")}
      />
      <ConfirmDialog
        open={confirming === "bureauDown"}
        onOpenChange={(open) => setConfirming(open ? "bureauDown" : null)}
        title={`${data.bureauDown ? "Turn off" : "Turn on"} the bureau-down flag?`}
        description={data.bureauDown ? "The credit bureau is treated as available again." : "Every new application is routed to manual review as a bureau outage, until this is turned off again."}
        okLabel={data.bureauDown ? "Turn off" : "Turn on"}
        danger={!data.bureauDown}
        onConfirm={() => toggle("bureauDown")}
      />
      <ConfirmDialog
        open={confirming === "coreBankingDown"}
        onOpenChange={(open) => setConfirming(open ? "coreBankingDown" : null)}
        title={`${data.coreBankingDown ? "Turn off" : "Turn on"} the core-banking simulated-failure flag?`}
        description={data.coreBankingDown ? "Core banking is treated as available again." : "Every booking check attempted afterward fails with a recorded reason, until this is turned off again."}
        okLabel={data.coreBankingDown ? "Turn off" : "Turn on"}
        danger={!data.coreBankingDown}
        onConfirm={() => toggle("coreBankingDown")}
      />
      <ConfirmDialog
        open={confirming === "authority"}
        onOpenChange={(open) => setConfirming(open ? "authority" : null)}
        title="Change the delegated-authority limit?"
        description="Takes effect on the next approval attempt; a case already sitting with an approver keeps the limit that applied when it was routed to them."
        okLabel="Save"
        onConfirm={saveAuthority}
      />
    </>
  )
}
