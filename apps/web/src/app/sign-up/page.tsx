"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Button, Input, Label } from "@aim-ready/ui"

import { ErrorNote } from "@/components/portal"
import { navigateHard } from "@/lib/navigation"
import { register } from "@/lib/auth"

const signUpSchema = z.object({
  name: z.string().min(1, "Enter your full name."),
  email: z.string().email("Enter a valid email."),
  password: z.string().min(8, "Use at least 8 characters."),
  age: z.number().int().min(18, "You must be at least 18.").max(100, "Enter a valid age."),
})
type SignUpValues = z.infer<typeof signUpSchema>

/**
 * Real self-service borrower registration - distinct from the existing
 * simulated `/sign-in` screen's own real login call. See
 * `@/lib/auth`'s own doc comment for the real/simulated boundary a
 * newly-registered borrower hits immediately after this.
 */
export default function SignUpPage() {
  const [error, setError] = React.useState("")
  const form = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: "", email: "", password: "", age: 0 },
  })

  const onSubmit = form.handleSubmit(async (v) => {
    const res = await register(v)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setError("")
    navigateHard("/my-applications")
  })

  return (
    <div className="mx-auto mt-5 max-w-[420px] sm:mt-12 sm:rounded-3xl sm:border sm:border-border sm:bg-paper sm:p-7">
      <h2 className="text-2xl tracking-[-0.03em]">Create your account</h2>
      <p className="mt-1 mb-[22px] text-[13.5px] text-muted-foreground">Sign up for Kalinaw Bank online.</p>
      <form noValidate onSubmit={onSubmit} onChange={() => error && setError("")}>
        <div className="mb-3 grid gap-[5px]">
          <Label htmlFor="bw-name">Full name</Label>
          <Input id="bw-name" autoComplete="name" {...form.register("name")} />
          {form.formState.errors.name && <ErrorNote>{form.formState.errors.name.message}</ErrorNote>}
        </div>
        <div className="mb-3 grid gap-[5px]">
          <Label htmlFor="bw-email">Email</Label>
          <Input id="bw-email" type="email" autoComplete="username" {...form.register("email")} />
          {form.formState.errors.email && <ErrorNote>{form.formState.errors.email.message}</ErrorNote>}
        </div>
        <div className="mb-3 grid gap-[5px]">
          <Label htmlFor="bw-password">Password</Label>
          <Input id="bw-password" type="password" autoComplete="new-password" {...form.register("password")} />
          {form.formState.errors.password && <ErrorNote>{form.formState.errors.password.message}</ErrorNote>}
        </div>
        <div className="mb-3 grid gap-[5px]">
          <Label htmlFor="bw-age">Age</Label>
          <Input id="bw-age" type="number" {...form.register("age", { valueAsNumber: true })} />
          {form.formState.errors.age && <ErrorNote>{form.formState.errors.age.message}</ErrorNote>}
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" variant="primary" wide size="lg">
          Create account
        </Button>
      </form>
    </div>
  )
}
