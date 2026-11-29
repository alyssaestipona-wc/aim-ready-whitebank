"use client"

import { Button, Card, ListView, PageHeader, StatusPill, useToast, type ListColumn } from "@aim-ready/ui"
import { formatPeso } from "@aim-ready/core"
import type { SigningQueueItem } from "@aim-ready/contracts"
import { useRouter } from "next/navigation"
import * as React from "react"

import { isReadOnly, useSessionRole } from "@/mock"
import { getSigningQueue, resendSignatureRequest } from "@/mock/actions/applications"

type Row = { app: SigningQueueItem; doc: SigningQueueItem["documents"][number] }

function toRows(items: SigningQueueItem[]): Row[] {
  const rows: Row[] = []
  for (const app of items) {
    for (const doc of app.documents) {
      if (doc.status === "Sent for signature") rows.push({ app, doc })
    }
  }
  return rows
}

/**
 * DOC-4's real "Documents and signing" status screen. Closing documents
 * now generate and get a real cryptographic signature automatically via
 * the borrower's own accept-offer/sign-documents flow (real-document-
 * generation-and-storage) - there is nothing left to manually "generate
 * and send" here. This screen exists so loan operations can see which
 * documents are still awaiting the borrower's signature and log a
 * follow-up; see design.md of `real-signing-status-screen` for why
 * "resend" only records a timestamp rather than pretending to trigger a
 * real notification that nothing in this build would actually send.
 */
export default function SigningPage() {
  const router = useRouter()
  const role = useSessionRole()
  const toast = useToast()
  const ro = isReadOnly(role)
  const [items, setItems] = React.useState<SigningQueueItem[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [resending, setResending] = React.useState<string | null>(null)

  function applyResult(res: Awaited<ReturnType<typeof getSigningQueue>>) {
    if (res.ok) {
      setItems(res.data)
      setError(null)
    } else {
      setError(res.error)
    }
  }

  React.useEffect(() => {
    getSigningQueue().then(applyResult)
  }, [])

  async function load() {
    applyResult(await getSigningQueue())
  }

  async function resend(applicationId: string, itemId: string) {
    const key = `${applicationId}:${itemId}`
    setResending(key)
    const res = await resendSignatureRequest(applicationId, itemId)
    setResending(null)
    if (!res.ok) {
      toast(res.error, "bad")
      return
    }
    toast("Follow-up logged on the case")
    await load()
  }

  const rows = items ? toRows(items) : null

  const columns: ListColumn<Row>[] = [
    {
      header: "Applicant",
      cell: (r) => (
        <>
          <b className="font-semibold text-strong">{r.app.borrowerName}</b>
          <br />
          <small className="mono text-muted-foreground">{r.app.id}</small>
        </>
      ),
    },
    { header: "Approved terms", cell: (r) => `${formatPeso(r.app.amount)} / ${r.app.tenor} mo` },
    { header: "Document", cell: (r) => r.doc.label },
    { header: "Status", cell: () => <StatusPill tone="warn">Sent · awaiting signature</StatusPill> },
    {
      header: "Last follow-up",
      cell: (r) => (r.doc.remindedAt ? new Date(r.doc.remindedAt).toLocaleString() : <span className="text-muted-foreground">Never</span>),
    },
    {
      header: "",
      cell: (r) => (
        <Button
          size="sm"
          variant="primary"
          disabled={ro || resending === `${r.app.id}:${r.doc.itemId}`}
          title={ro ? "Read-only access" : undefined}
          onClick={async (e) => {
            e.stopPropagation()
            await resend(r.app.id, r.doc.itemId)
          }}
        >
          Resend signature request
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        eyebrow="Closing and booking"
        title="Documents and signing"
        description="Closing documents generate and get a real cryptographic signature automatically once a borrower accepts an offer. This screen tracks which are still waiting on the borrower's signature, and lets loan operations log a follow-up."
      />
      <Card>
        {error ? (
          <p role="alert">{error}</p>
        ) : rows === null ? (
          <p>Loading…</p>
        ) : (
          <ListView
            label="Documents and signing"
            items={rows}
            searchPlaceholder="Search name or case ID"
            searchText={(r) => `${r.app.borrowerName} ${r.app.id}`}
            rowKey={(r) => `${r.app.id}:${r.doc.itemId}`}
            onRowActivate={(r) => router.push(`/live-applications/${r.app.id}`)}
            emptyMessage="No documents awaiting a signature"
            columns={columns}
          />
        )}
      </Card>
    </>
  )
}
