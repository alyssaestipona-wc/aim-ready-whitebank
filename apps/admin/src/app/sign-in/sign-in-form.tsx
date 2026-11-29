"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Button, Input, Label } from "@aim-ready/ui"
import * as React from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { signIn } from "@/mock"
import { pathOf, LANDING } from "@/lib/access"
import { navigateHard } from "@/lib/navigation"

const credentialsSchema = z.object({ email: z.string(), password: z.string() })

/** Admin sign-in: email and password. */
export function SignInForm() {
  const [error, setError] = React.useState("")
  const creds = useForm<z.infer<typeof credentialsSchema>>({ resolver: zodResolver(credentialsSchema), defaultValues: { email: "", password: "" } })

  const onCredentials = creds.handleSubmit(async (v) => {
    const r = await signIn(v.email, v.password)
    if (!r.ok) return setError(r.error)
    navigateHard(pathOf(LANDING[r.role]))
  })

  const errorNote = error ? (
    <div role="alert" className="mb-3.5 rounded-lg border border-danger-line bg-danger-bg px-3.5 py-3 text-sm font-semibold text-danger">
      {error}
    </div>
  ) : null

  return (
    <form onSubmit={onCredentials} noValidate>
      <div className="mb-3 grid gap-[5px]">
        <Label htmlFor="si-email">Email</Label>
        <Input id="si-email" type="email" autoComplete="username" aria-invalid={!!error || undefined} {...creds.register("email")} />
      </div>
      <div className="mb-3 grid gap-[5px]">
        <Label htmlFor="si-pw">Password</Label>
        <Input id="si-pw" type="password" autoComplete="current-password" aria-invalid={!!error || undefined} {...creds.register("password")} />
      </div>
      {errorNote}
      <Button type="submit" variant="primary" wide className="py-2.5">
        Sign in
      </Button>
    </form>
  )
}
