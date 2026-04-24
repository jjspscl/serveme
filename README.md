# serveme

A small, self-contained file drop: a **Go** HTTP server that serves a **Vite + React + shadcn/ui** frontend for uploading and downloading files into a local `./dir/` folder. The whole app ships as a **single binary** with the UI embedded.

[![Go](https://img.shields.io/badge/Go-1.26+-00ADD8?logo=go)](https://go.dev)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite)](https://vitejs.dev)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-new--york-000)](https://ui.shadcn.com)
[![mise](https://img.shields.io/badge/mise-tasks-FFA500)](https://mise.jdx.dev)

---

## Features

- **Drag-and-drop multi-file upload** with per-file progress bars
- **Streaming uploads** (no in-memory buffering, no size cap by default)
- **Auto-rename on filename collision** (`name.txt` → `name (1).txt` → `name (2).txt`…)
- **Download** any stored file with the correct original filename
- **Delete** with a confirmation dialog
- **HTTP Basic auth** gated by environment variables (off by default for local dev)
- **Single binary deploy** — Go binary embeds the built React UI via `go:embed`
- **Path traversal hardening** (`filepath.Base` + character validation)
- **Live UI feedback** via toast notifications (sonner) and React Query cache invalidation

---

## Tech stack

### Backend (Go)

| Package | Purpose |
| --- | --- |
| [`github.com/go-chi/chi/v5`](https://github.com/go-chi/chi) | HTTP router + middleware (Logger, Recoverer, RequestID, Compress) |
| [`github.com/go-chi/cors`](https://github.com/go-chi/cors) | CORS for the Vite dev server (`http://localhost:5173`) |
| [`github.com/joho/godotenv`](https://github.com/joho/godotenv) | Optional `.env` loading in dev |
| `embed` (stdlib) | Embeds `web/dist` into the binary |

### Frontend (Vite + React + shadcn/ui)

| Package | Purpose |
| --- | --- |
| `react` 19 + `typescript` | App framework |
| `vite` 8 + `@vitejs/plugin-react` | Build tooling & dev server |
| `tailwindcss` 4 + `@tailwindcss/vite` | Styling |
| `shadcn/ui` (new-york style, neutral palette) | UI primitives: `button`, `card`, `input`, `table`, `progress`, `dialog`, `sonner`, `badge` |
| `@tanstack/react-query` | Server-state cache for the file list |
| `axios` | HTTP client with `onUploadProgress` for upload progress |
| `react-dropzone` | Drag-and-drop multi-file selection |
| `lucide-react` | Icons |
| `sonner` | Toast notifications |

---

## Repository layout

```
serveme/
├── .gitignore           # ignores /dir, /web/node_modules, /web/dist, ./serveme binary, /bin, .env
├── mise.toml            # pinned tool versions + tasks (dev, serve, tunnel, …)
├── go.mod / go.sum
├── main.go              # Go server: chi router + handlers + embedded SPA
├── dir/                 # File storage (gitignored, created at runtime)
├── bin/                 # Local tool installs (e.g. ngrok); gitignored
└── web/                 # Vite-React frontend
    ├── components.json  # shadcn config
    ├── vite.config.ts   # Tailwind v4 plugin + @ alias
    ├── src/
    │   ├── App.tsx
    │   ├── lib/
    │   │   ├── api.ts          # axios client + auth + helpers
    │   │   └── utils.ts        # cn() helper
    │   └── components/
    │       ├── AuthDialog.tsx  # Basic auth credentials prompt
    │       ├── FileUploader.tsx
    │       ├── FileList.tsx
    │       └── ui/             # shadcn components
    └── dist/                   # built bundle (embedded into Go binary)
```

---

## Prerequisites

- **Go** 1.22+ (built and tested against 1.26)
- **Node.js** 20+ and **npm** 10+
- _(Recommended)_ [**mise**](https://mise.jdx.dev) — pins exact tool versions and ships ready-made tasks (`dev`, `serve`, `tunnel`, …)

---

## Quick start (with mise)

This is the fastest path. `mise` installs Go and Node at the versions pinned in `mise.toml`, then exposes a handful of tasks.

```bash
git clone https://github.com/jjspscl/serveme.git
cd serveme
mise trust          # one-time: trust the project's mise.toml
mise install        # installs Go + Node at pinned versions
```

### Run locally (dev mode — hot reload)

```bash
mise run dev
```

This boots the Go API on `:8080` **and** the Vite dev server on `:5173` in one shot. Open <http://localhost:5173>.

If you only want one half:

```bash
mise run dev-api    # API only on :8080
mise run dev-ui     # UI only on :5173 (binds 0.0.0.0)
```

### Build & serve the single binary

```bash
mise run serve
```

This builds `web/dist`, builds `./serveme` with the UI embedded, and runs it on `:8080`. Open <http://localhost:8080>.

### Expose it on the public internet via ngrok

```bash
export NGROK_AUTHTOKEN=<your-ngrok-token>     # one-time; from https://dashboard.ngrok.com
mise run serve-tunnel
```

`serve-tunnel` builds the binary, starts it in the background, downloads ngrok into `./bin/` if missing, and opens a public HTTPS tunnel that forwards to `localhost:8080`. Copy the `https://<random>.ngrok-free.app` URL ngrok prints.

If you already have serveme (or anything else) running on `:8080`, run just the tunnel:

```bash
mise run tunnel
```

> **Always** set `BASIC_AUTH_USER` / `BASIC_AUTH_PASS` (e.g. in `.env`) before tunneling — the public URL has no built-in auth and uploads have no size cap.

### All available tasks

```bash
mise tasks
```

| Task | What it does |
| --- | --- |
| `dev` | Runs Go API + Vite dev server together (hot reload) |
| `dev-api` | Runs the Go API only |
| `dev-ui` | Runs the Vite dev server only (binds `0.0.0.0:5173`) |
| `web-install` | `npm install` inside `web/` |
| `web-build` | Builds the frontend bundle into `web/dist` |
| `build` | Builds `./serveme` with the UI embedded |
| `serve` | Builds (if needed) and runs the single binary |
| `tunnel-install` | Downloads ngrok into `./bin/` |
| `tunnel` | Opens an ngrok tunnel to `localhost:$PORT` |
| `serve-tunnel` | `serve` + `tunnel` together |
| `clean` | Removes `serveme`, `web/dist`, `web/node_modules` |

---

## Quick start (without mise)

### Option A — Single binary

```bash
cd web && npm install && npm run build && cd ..
go build -o serveme .
./serveme
# -> serveme listening on :8080 (storage=dir)
```

Open <http://localhost:8080>.

### Option B — Dev mode (two terminals)

**Terminal 1 — Go API on `:8080`:**

```bash
go run .
```

**Terminal 2 — Vite UI on `:5173`:**

```bash
cd web
npm install   # only first time
npm run dev
```

Create `web/.env.local` so the dev UI knows where the API lives:

```ini
VITE_API_URL=http://localhost:8080
```

Open <http://localhost:5173>. CORS for that origin is allowed by the Go server out of the box.

---

## Configuration

All configuration is via environment variables. A `.env` file in the project root is auto-loaded.

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | TCP port for the Go server |
| `BASIC_AUTH_USER` | _(unset)_ | If set with `BASIC_AUTH_PASS`, enables HTTP Basic auth on `/api/*` |
| `BASIC_AUTH_PASS` | _(unset)_ | Password for Basic auth |
| `CORS_ORIGINS` | _(unset)_ | Comma-separated extra origins to allow (in addition to `localhost:5173` / `127.0.0.1:5173` / any `*:5173`) |
| `VITE_API_URL` | _(empty / same-origin)_ | Frontend-only: base URL for API calls. Leave unset for single-binary deploys; set to the Go server URL when running the Vite dev server. |

Example `.env`:

```ini
PORT=8080
BASIC_AUTH_USER=admin
BASIC_AUTH_PASS=change-me-please
```

> When auth is enabled and the UI gets a `401`, a sign-in dialog appears. Credentials are stored in `sessionStorage` and sent as `Authorization: Basic …` on every request.

---

## API reference

All `/api/*` routes require Basic auth when `BASIC_AUTH_USER` and `BASIC_AUTH_PASS` are set.

### `GET /healthz`

Liveness probe (no auth).

```bash
curl http://localhost:8080/healthz
# ok
```

### `GET /api/files`

List files in `./dir/`.

```bash
curl -u admin:secret http://localhost:8080/api/files
# [
#   {"name":"hello.txt","size":12,"modifiedAt":"2026-04-24T14:36:59Z"}
# ]
```

### `POST /api/upload`

Multipart upload. The form field name must be `file`. Multiple files per request are supported. Uploads are streamed straight to disk.

```bash
curl -u admin:secret \
  -F "file=@./hello.txt" \
  -F "file=@./readme.md" \
  http://localhost:8080/api/upload
# [
#   {"originalName":"hello.txt","savedName":"hello.txt","size":12},
#   {"originalName":"readme.md","savedName":"readme.md","size":1024}
# ]
```

If a filename already exists the server saves the new one as `name (N).ext`:

```bash
curl -u admin:secret -F "file=@./hello.txt" http://localhost:8080/api/upload
# [{"originalName":"hello.txt","savedName":"hello (1).txt","size":12}]
```

### `GET /api/files/{name}`

Stream-download a file. Sends `Content-Disposition: attachment` with an RFC 5987–encoded filename.

```bash
curl -u admin:secret -OJ http://localhost:8080/api/files/hello.txt
```

### `DELETE /api/files/{name}`

Permanently remove a file. Returns `204 No Content`.

```bash
curl -u admin:secret -X DELETE http://localhost:8080/api/files/hello.txt
```

### Error codes

| Status | Meaning |
| --- | --- |
| `400` | Invalid filename / malformed multipart request |
| `401` | Missing or wrong Basic auth credentials |
| `404` | File not found (or path traversal attempt blocked) |
| `500` | I/O error |

---

## Storage & safety

- All files live in **`./dir/`** relative to the working directory. The folder is created at startup if missing and is **gitignored**.
- Filenames are validated with `filepath.Base` and rejected if they contain `/`, `\`, `.`, or `..` segments — this blocks path-traversal attacks like `/api/files/..%2Fmain.go`.
- Uploads are streamed using `r.MultipartReader()` so files of arbitrary size never sit fully in memory. There is **no built-in size cap** — set one via a reverse proxy if you expose this publicly.
- Filename collisions never overwrite existing data; the server retries with `name (1).ext`, `name (2).ext`, … using `O_CREATE|O_EXCL` for race-safety.

---

## Production checklist

`serveme` is intentionally minimal. Before exposing it beyond `localhost`:

- [ ] **Always set `BASIC_AUTH_USER` / `BASIC_AUTH_PASS`** (or front it with another auth layer).
- [ ] **Terminate TLS at a reverse proxy** (Caddy, nginx, Traefik). The Go server speaks plain HTTP.
- [ ] **Cap upload size** at the proxy (`client_max_body_size` in nginx, etc.) to prevent disk-fill DoS.
- [ ] **Mount `./dir/` on a volume** with appropriate quota and backup policy.
- [ ] Consider running behind an authenticated tunnel (Tailscale, Cloudflare Access) instead of the public internet.

### Example systemd unit

```ini
[Unit]
Description=serveme file drop
After=network.target

[Service]
WorkingDirectory=/opt/serveme
ExecStart=/opt/serveme/serveme
Environment=PORT=8080
Environment=BASIC_AUTH_USER=admin
Environment=BASIC_AUTH_PASS=change-me-please
Restart=on-failure
User=serveme
Group=serveme

[Install]
WantedBy=multi-user.target
```

---

## Exposing serveme beyond localhost

### Same LAN (other devices on your Wi-Fi)

The Go server already binds to `0.0.0.0`, so any device on the same network can reach it at `http://<your-lan-ip>:8080` once the firewall allows port 8080.

**On WSL2** the Linux IP is NAT'd, so LAN devices can't reach it directly. Either:

- **Enable mirrored networking** (Windows 11 22H2+) — add to `C:\Users\<you>\.wslconfig`:
  ```ini
  [wsl2]
  networkingMode=mirrored
  ```
  Restart with `wsl --shutdown`. WSL then shares Windows' network stack and `:8080` is reachable on the Windows LAN IP automatically.
- **Or add a Windows portproxy** (run in PowerShell as Admin):
  ```powershell
  $wslIp = (wsl hostname -I).Trim().Split(' ')[0]
  netsh interface portproxy add v4tov4 listenport=8080 listenaddress=0.0.0.0 connectport=8080 connectaddress=$wslIp
  New-NetFirewallRule -DisplayName "serveme 8080" -Direction Inbound -LocalPort 8080 -Protocol TCP -Action Allow
  ```
  Re-run the `portproxy` line after each WSL restart (the WSL IP changes).

### Public internet via ngrok

The simplest way to share serveme with someone off your network:

```bash
export NGROK_AUTHTOKEN=<your-token>     # https://dashboard.ngrok.com
mise run serve-tunnel
```

That builds the binary, runs it on `:8080`, and prints a public `https://<random>.ngrok-free.app` URL.

If serveme is already running, just open the tunnel:

```bash
mise run tunnel
```

> **Always set `BASIC_AUTH_USER` / `BASIC_AUTH_PASS`** before tunneling — the public URL has no auth and uploads have no size cap.

---



### Adding more shadcn components

```bash
cd web
npx shadcn@latest add <component>
```

### Re-embedding the UI

The Go binary embeds `web/dist` via `//go:embed all:web/dist` in `main.go`. After UI changes you must rebuild both:

```bash
cd web && npm run build && cd ..
go build -o serveme .
```

### Project conventions

- Frontend uses the `@/*` path alias mapped to `web/src/*` (configured in `tsconfig.json` and `vite.config.ts`).
- All API calls go through `web/src/lib/api.ts`, which also handles Basic auth headers and `401` handling.
- Server state is managed by React Query; mutations invalidate the `["files"]` query to keep the table fresh.

---

## License

MIT — do whatever you like.
