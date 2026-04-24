import { useCallback, useState } from "react"
import { useDropzone } from "react-dropzone"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Badge } from "@/components/ui/badge"
import { uploadFile } from "@/lib/api"
import { Upload, CheckCircle2, XCircle } from "lucide-react"
import { toast } from "sonner"

type ItemState = {
  id: string
  file: File
  pct: number
  status: "uploading" | "done" | "error"
  error?: string
  savedName?: string
}

type Props = {
  onUploaded: () => void
}

export function FileUploader({ onUploaded }: Props) {
  const [items, setItems] = useState<ItemState[]>([])

  const update = useCallback((id: string, patch: Partial<ItemState>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)))
  }, [])

  const onDrop = useCallback(
    (accepted: File[]) => {
      if (accepted.length === 0) return
      const newItems: ItemState[] = accepted.map((f) => ({
        id: `${f.name}-${f.size}-${Date.now()}-${Math.random()}`,
        file: f,
        pct: 0,
        status: "uploading",
      }))
      setItems((prev) => [...newItems, ...prev])

      newItems.forEach(async (it) => {
        try {
          const res = await uploadFile(it.file, (pct) => update(it.id, { pct }))
          update(it.id, { status: "done", pct: 100, savedName: res[0]?.savedName })
          toast.success(`Uploaded ${res[0]?.savedName ?? it.file.name}`)
          onUploaded()
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Upload failed"
          update(it.id, { status: "error", error: msg })
          toast.error(`Failed to upload ${it.file.name}: ${msg}`)
        }
      })
    },
    [onUploaded, update],
  )

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop, multiple: true })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          {...getRootProps()}
          className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-10 text-center cursor-pointer transition-colors ${
            isDragActive ? "border-primary bg-accent" : "border-muted-foreground/30 hover:bg-accent/40"
          }`}
        >
          <input {...getInputProps()} />
          <Upload className="size-8 mb-3 text-muted-foreground" />
          {isDragActive ? (
            <p>Drop files here…</p>
          ) : (
            <>
              <p className="font-medium">Drag & drop files here</p>
              <p className="text-sm text-muted-foreground">or click to select (multiple files supported)</p>
            </>
          )}
        </div>

        {items.length > 0 && (
          <div className="space-y-2">
            {items.map((it) => (
              <div key={it.id} className="rounded-md border p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{it.file.name}</p>
                    <p className="text-xs text-muted-foreground">{formatBytes(it.file.size)}</p>
                  </div>
                  {it.status === "done" && (
                    <Badge variant="secondary" className="gap-1">
                      <CheckCircle2 className="size-3" />
                      Done
                    </Badge>
                  )}
                  {it.status === "error" && (
                    <Badge variant="destructive" className="gap-1">
                      <XCircle className="size-3" />
                      Error
                    </Badge>
                  )}
                  {it.status === "uploading" && (
                    <Badge variant="outline">{it.pct}%</Badge>
                  )}
                </div>
                <Progress value={it.pct} />
                {it.error && <p className="text-xs text-destructive mt-1">{it.error}</p>}
                {it.savedName && it.savedName !== it.file.name && (
                  <p className="text-xs text-muted-foreground mt-1">Saved as: {it.savedName}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ["KB", "MB", "GB", "TB"]
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(1)} ${units[i]}`
}
