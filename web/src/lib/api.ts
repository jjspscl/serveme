import axios, { AxiosError } from "axios"

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? ""

const AUTH_KEY = "serveme.auth"

export function getStoredAuth(): string | null {
  return sessionStorage.getItem(AUTH_KEY)
}

export function setStoredAuth(user: string, pass: string) {
  const token = btoa(`${user}:${pass}`)
  sessionStorage.setItem(AUTH_KEY, token)
}

export function clearStoredAuth() {
  sessionStorage.removeItem(AUTH_KEY)
}

export const api = axios.create({
  baseURL: API_BASE || undefined,
})

api.interceptors.request.use((config) => {
  const token = getStoredAuth()
  if (token) {
    config.headers.Authorization = `Basic ${token}`
  }
  return config
})

let onUnauthorized: (() => void) | null = null
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn
}

api.interceptors.response.use(
  (r) => r,
  (err: AxiosError) => {
    if (err.response?.status === 401) {
      clearStoredAuth()
      onUnauthorized?.()
    }
    return Promise.reject(err)
  },
)

export type FileInfo = {
  name: string
  size: number
  modifiedAt: string
}

export type UploadResult = {
  originalName: string
  savedName: string
  size: number
}

export async function listFiles(): Promise<FileInfo[]> {
  const { data } = await api.get<FileInfo[]>("/api/files")
  return data ?? []
}

export async function deleteFile(name: string): Promise<void> {
  await api.delete(`/api/files/${encodeURIComponent(name)}`)
}

export function downloadUrl(name: string): string {
  return `${API_BASE}/api/files/${encodeURIComponent(name)}`
}

export async function downloadFile(name: string): Promise<void> {
  const res = await api.get(`/api/files/${encodeURIComponent(name)}`, {
    responseType: "blob",
  })
  const blob = res.data as Blob
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export async function uploadFile(
  file: File,
  onProgress: (pct: number) => void,
): Promise<UploadResult[]> {
  const fd = new FormData()
  fd.append("file", file)
  const { data } = await api.post<UploadResult[]>("/api/upload", fd, {
    onUploadProgress: (e) => {
      if (e.total) onProgress(Math.round((e.loaded / e.total) * 100))
    },
  })
  return data
}
