"use client"

import { Card, CardHeader, CardTitle, PageHeader } from "@aim-ready/ui"
import * as React from "react"

import { getSegregationOfDuties } from "@/mock/actions/applications"

/**
 * WF-11's "Segregation of duties screen": every blocked self-approval
 * attempt (from the audit log) and every clean maker-checker pair (derived
 * from already-decided real applications) - compliance-only, read-only.
 * The underlying rule itself is already real and enforced in `decide()`;
 * this screen only makes its effect visible.
 */
export default function LiveSegregationPage() {
  const [data, setData] = React.useState<Awaited<ReturnType<typeof getSegregationOfDuties>> | null>(null)
  const requestIdRef = React.useRef(0)

  React.useEffect(() => {
    const requestId = ++requestIdRef.current
    getSegregationOfDuties().then((res) => {
      if (requestId !== requestIdRef.current) return
      setData(res)
    })
  }, [])

  if (data === null) {
    return (
      <>
        <PageHeader eyebrow="Compliance" title="Segregation of duties" description="Blocked self-approval attempts and clean maker-checker pairs, from real decisions." />
        <p>Loading…</p>
      </>
    )
  }
  if (!data.ok) {
    return (
      <>
        <PageHeader eyebrow="Compliance" title="Segregation of duties" description="Blocked self-approval attempts and clean maker-checker pairs, from real decisions." />
        <p role="alert">{data.error}</p>
      </>
    )
  }

  const { blockedAttempts, cleanPairs } = data.data

  return (
    <>
      <PageHeader eyebrow="Compliance" title="Segregation of duties" description="Blocked self-approval attempts and clean maker-checker pairs, from real decisions." />
      <Card>
        <CardHeader>
          <CardTitle>Blocked self-approval attempts</CardTitle>
        </CardHeader>
        {blockedAttempts.length === 0 ? (
          <p>No blocked attempts.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Application</th>
                <th>Attempted by</th>
                <th>At</th>
              </tr>
            </thead>
            <tbody>
              {blockedAttempts.map((a, i) => (
                <tr key={i}>
                  <td>{a.applicationId}</td>
                  <td>{a.actorEmail}</td>
                  <td>{a.at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Clean maker-checker pairs</CardTitle>
        </CardHeader>
        {cleanPairs.length === 0 ? (
          <p>No decided applications yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Application</th>
                <th>Recommended by</th>
                <th>Decided by</th>
                <th>Outcome</th>
                <th>Decided at</th>
              </tr>
            </thead>
            <tbody>
              {cleanPairs.map((p) => (
                <tr key={p.applicationId}>
                  <td>{p.applicationId}</td>
                  <td>{p.recommendedBy}</td>
                  <td>{p.decidedBy}</td>
                  <td>{p.outcome}</td>
                  <td>{p.decidedAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  )
}
