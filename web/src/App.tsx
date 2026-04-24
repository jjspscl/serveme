import { useEffect, useState } from "react"
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query"
import { Toaster } from "@/components/ui/sonner"
import { Button } from "@/components/ui/button"
import { FileUploader } from "@/components/FileUploader"
import { FileList } from "@/components/FileList"
import { AuthDialog } from "@/components/AuthDialog"
import {
  clearStoredAuth,
  getStoredAuth,
  setUnauthorizedHandler,
} from "@/lib/api"
import { LogOut } from "lucide-react"

const queryClient = new QueryClient()

function Shell() {
  const qc = useQueryClient()
  const [authOpen, setAuthOpen] = useState(false)
  const [hasAuth, setHasAuth] = useState<boolean>(!!getStoredAuth())

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setHasAuth(false)
      setAuthOpen(true)
    })
  }, [])

  function signOut() {
    clearStoredAuth()
    setHasAuth(false)
    qc.clear()
  }

  return (
    <div className="min-h-svh bg-background">
      <header className="border-b">
        <div className="mx-auto max-w-5xl px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold">serveme</h1>
            <p className="text-sm text-muted-foreground">
              Upload &amp; download files in <code className="font-mono">./dir</code>
            </p>
          </div>
          {hasAuth && (
            <Button variant="outline" size="sm" onClick={signOut}>
              <LogOut className="size-4" />
              Sign out
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 space-y-6">
        <FileUploader onUploaded={() => qc.invalidateQueries({ queryKey: ["files"] })} />
        <FileList />
      </main>

      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onSuccess={() => {
          setHasAuth(true)
          qc.invalidateQueries({ queryKey: ["files"] })
        }}
      />
    </div>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Shell />
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  )
}
