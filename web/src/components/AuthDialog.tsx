import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { setStoredAuth } from "@/lib/api"

type Props = {
  open: boolean
  onOpenChange: (v: boolean) => void
  onSuccess: () => void
}

export function AuthDialog({ open, onOpenChange, onSuccess }: Props) {
  const [user, setUser] = useState("")
  const [pass, setPass] = useState("")

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setStoredAuth(user, pass)
    onSuccess()
    onOpenChange(false)
    setPass("")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Sign in</DialogTitle>
            <DialogDescription>
              The server requires HTTP Basic authentication.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-4">
            <Input
              autoFocus
              placeholder="Username"
              value={user}
              onChange={(e) => setUser(e.target.value)}
            />
            <Input
              placeholder="Password"
              type="password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit">Sign in</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
