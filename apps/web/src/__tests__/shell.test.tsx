import { screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { nav } from "@/test/nav"
import { renderPage, resetAll } from "@/test/utils"

describe("PortalShell", () => {
  beforeEach(() => resetAll())

  it("shows a Sign out control for a real session with no simulated borrower record, without redirecting to sign-in", async () => {
    document.cookie = "wbl_borrower_identity=someone%40example.com; path=/"
    renderPage(<div>Real screen content</div>, "/my-applications")

    await waitFor(() => expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument())
    expect(screen.queryByLabelText("Profile")).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Inbox/)).not.toBeInTheDocument()
    expect(nav.replace).not.toHaveBeenCalledWith("/sign-in")
  })

  it("redirects a real-but-not-simulated session away from sign-up", async () => {
    document.cookie = "wbl_borrower_identity=someone%40example.com; path=/"
    renderPage(<div>Sign up form</div>, "/sign-up")

    await waitFor(() => expect(nav.hard).toHaveBeenCalledWith("/my-applications"))
  })
})
