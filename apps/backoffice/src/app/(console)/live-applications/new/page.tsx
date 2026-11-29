"use client"

import { Button, Card, Checkbox, Input, Label, MoneyInput, NativeSelect, NativeSelectOption, PageHeader, useToast } from "@aim-ready/ui"
import { fromCentavos, formatPeso, monthlyPayment, toCentavos, type Centavos } from "@aim-ready/core"
import type { CreateBranchApplicationRequest } from "@aim-ready/contracts"
import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"

import { submitBranchApplication } from "@/mock/actions/applications"

type ProductCode = "PL" | "SL"

/**
 * Display hints only, lifted from the real `PRODUCTS` the API enforces
 * (`apps/api/src/applications/policy.ts`) - the server is the authority on
 * the actual min/max, this just avoids a round trip for the common case.
 */
const PRODUCT_HINTS: Record<ProductCode, { name: string; min: Centavos; max: Centavos; tenorMin: number; tenorMax: number }> = {
  PL: { name: "Personal loan", min: toCentavos(20000), max: toCentavos(500000), tenorMin: 6, tenorMax: 36 },
  SL: { name: "Salary loan", min: toCentavos(10000), max: toCentavos(300000), tenorMin: 6, tenorMax: 24 },
}

type Draft = {
  customerEmail: string
  customerName: string
  customerAge: string
  product: ProductCode
  amount: Centavos | null
  tenor: number
  income: Centavos | null
  obligations: Centavos | null
  purpose: string
  consentCredit: boolean
  consentData: boolean
  consentTerms: boolean
}

const BLANK: Draft = {
  customerEmail: "",
  customerName: "",
  customerAge: "",
  product: "PL",
  amount: null,
  tenor: 12,
  income: null,
  obligations: null,
  purpose: "",
  consentCredit: false,
  consentData: false,
  consentTerms: false,
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="mb-3 grid gap-[5px]">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {error && (
        <span id={`${id}-err`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </span>
      )}
    </div>
  )
}

/**
 * INT-2: a branch officer captures a walk-in, new-to-bank customer's
 * application. Non-goals (see openspec proposal): no customer-reference
 * lookup/prefill, no OCR, no income-mismatch flagging, no "claim your
 * account" flow - a returning customer (same email) is matched server-side
 * and reuses their existing record instead of provisioning a duplicate.
 */
export default function NewLiveApplicationPage() {
  const router = useRouter()
  const toast = useToast()
  const [d, setD] = React.useState<Draft>(BLANK)
  const [error, setError] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }))

  const hint = PRODUCT_HINTS[d.product]
  const est = d.amount && d.tenor ? monthlyPayment(d.amount, d.tenor, 1.5) : null

  function clientErrors(): string | null {
    if (!d.customerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.customerEmail.trim())) return "Enter a valid customer email."
    if (!d.customerName.trim()) return "Enter the customer's full name."
    const age = Number(d.customerAge)
    if (!Number.isInteger(age) || age < 18 || age > 100) return "Customer age must be between 18 and 100."
    if (!d.amount || !d.income) return "Enter the loan amount and declared income."
    if (!d.purpose.trim()) return "Enter the purpose of the loan."
    if (!d.consentCredit || !d.consentData || !d.consentTerms) return "All three consents are required to proceed."
    return null
  }

  async function submit() {
    const clientError = clientErrors()
    if (clientError) {
      setError(clientError)
      return
    }
    setError(null)
    setSubmitting(true)
    const dto: CreateBranchApplicationRequest = {
      customerEmail: d.customerEmail.trim(),
      customerName: d.customerName.trim(),
      customerAge: Number(d.customerAge),
      product: d.product,
      amount: d.amount!,
      tenor: d.tenor,
      income: d.income!,
      obligations: d.obligations ?? 0,
      purpose: d.purpose.trim(),
      consentCredit: d.consentCredit,
      consentData: d.consentData,
      consentTerms: d.consentTerms,
    }
    const res = await submitBranchApplication(dto)
    setSubmitting(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    if (!res.data.ok) {
      setError(res.data.error)
      return
    }
    toast(`Application ${res.data.applicationId} submitted`)
    router.push(`/live-applications/${res.data.applicationId}`)
  }

  return (
    <>
      <div className="mb-2.5 text-[12.5px] text-muted-foreground">
        <Link href="/live-applications" className="text-muted-foreground no-underline hover:text-strong">
          Real applications
        </Link>{" "}
        / New branch application
      </div>
      <PageHeader
        eyebrow="Applications"
        title="New branch application"
        description="For a walk-in customer, through the real decision pipeline. A returning customer (same email) is matched to their existing record."
      />
      <Card>
        <h3 className="mt-0">Customer</h3>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-x-3">
          <Field id="ba-email" label="Email">
            <Input id="ba-email" type="email" value={d.customerEmail} onChange={(e) => set({ customerEmail: e.target.value })} />
          </Field>
          <Field id="ba-name" label="Full name">
            <Input id="ba-name" value={d.customerName} onChange={(e) => set({ customerName: e.target.value })} />
          </Field>
          <Field id="ba-age" label="Age">
            <Input id="ba-age" type="number" value={d.customerAge} onChange={(e) => set({ customerAge: e.target.value })} />
          </Field>
        </div>

        <h3>Loan request</h3>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-x-3">
          <Field id="ba-product" label="Product">
            <NativeSelect id="ba-product" value={d.product} onChange={(e) => set({ product: e.target.value as ProductCode })}>
              {Object.values(PRODUCT_HINTS).map((p, i) => (
                <NativeSelectOption key={Object.keys(PRODUCT_HINTS)[i]} value={Object.keys(PRODUCT_HINTS)[i]}>
                  {p.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field id="ba-purpose" label="Purpose">
            <Input id="ba-purpose" value={d.purpose} onChange={(e) => set({ purpose: e.target.value })} />
          </Field>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-x-3">
          <Field id="ba-amount" label="Amount" hint={`${formatPeso(hint.min)} to ${formatPeso(hint.max)}`}>
            <MoneyInput id="ba-amount" value={d.amount == null ? null : fromCentavos(d.amount)} onValueChange={(v) => set({ amount: v == null ? null : toCentavos(v) })} />
          </Field>
          <Field id="ba-tenor" label="Tenor (months)" hint={`${hint.tenorMin} to ${hint.tenorMax} months`}>
            <Input id="ba-tenor" type="number" value={String(d.tenor)} onChange={(e) => set({ tenor: Number(e.target.value) })} />
          </Field>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-x-3">
          <Field id="ba-income" label="Declared monthly income">
            <MoneyInput id="ba-income" value={d.income == null ? null : fromCentavos(d.income)} onValueChange={(v) => set({ income: v == null ? null : toCentavos(v) })} />
          </Field>
          <Field id="ba-obligations" label="Monthly obligations">
            <MoneyInput id="ba-obligations" value={d.obligations == null ? null : fromCentavos(d.obligations)} onValueChange={(v) => set({ obligations: v == null ? null : toCentavos(v) })} />
          </Field>
        </div>
        {est != null && (
          <p className="text-[12.5px] text-muted-foreground">
            Indicative monthly repayment <b className="tabular-nums">{formatPeso(est, { decimals: 2 })}</b> · grade C pricing (simulated)
          </p>
        )}

        <h3>Consent</h3>
        <p className="mt-0 mb-1.5 text-[12.5px] text-muted-foreground">Captured on the customer&apos;s behalf, each timestamped separately with terms v3.2.</p>
        {(
          [
            ["consentCredit", "Credit bureau check"],
            ["consentData", "Data processing (Data Privacy Act)"],
            ["consentTerms", "Terms and conditions v3.2"],
          ] as const
        ).map(([k, label]) => (
          <div key={k} className="flex items-start gap-2.5 py-1.5 text-sm">
            <Checkbox id={`ba-${k}`} checked={d[k]} onCheckedChange={(c) => set({ [k]: c === true } as Partial<Draft>)} />
            <Label htmlFor={`ba-${k}`} className="font-normal">
              {label}
            </Label>
          </div>
        ))}

        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-danger">
            {error}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" disabled={submitting} onClick={() => void submit()}>
            {submitting ? "Submitting…" : "Submit application"}
          </Button>
        </div>
      </Card>
    </>
  )
}
