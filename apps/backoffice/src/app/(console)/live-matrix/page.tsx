"use client"

import { Card, PageHeader } from "@aim-ready/ui"
import { formatPeso } from "@aim-ready/core"
import type { ApprovalAuthorityResponse } from "@aim-ready/contracts"
import * as React from "react"

import { getApprovalAuthority } from "@/mock/actions/tenant-config"

/**
 * Real, read-only delegated-authority limit from apps/api
 * (configurable-approval-matrix) - distinct from the existing simulated
 * `/config/matrix` screen, which keeps its own independent, richer
 * multi-level matrix unaffected by this requirement. Editable only by the
 * tenant administrator, in the real admin console.
 */
export default function LiveMatrixPage() {
  const [data, setData] = React.useState<ApprovalAuthorityResponse | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    getApprovalAuthority().then((res) => {
      if (cancelled) return
      if (res.ok) {
        setData(res.data)
        setError(null)
      } else {
        setError(res.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      <PageHeader
        eyebrow="My work"
        title="Delegated authority"
        description="The real, current limit an approver can decide within. Editable only by the tenant administrator, in Configuration."
      />
      <Card>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p>Loading…</p>
        ) : (
          <>
            <h2>Amount limit</h2>
            <p>{formatPeso(data.approverAmountLimit)}</p>
            <h2>Allowed grades</h2>
            <p>{data.approverGrades.join(', ')}</p>
          </>
        )}
      </Card>
    </>
  )
}
