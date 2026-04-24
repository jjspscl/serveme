package main

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/joho/godotenv"
)

//go:embed all:web/dist
var embeddedWeb embed.FS

const storageDir = "dir"

type fileInfo struct {
	Name       string    `json:"name"`
	Size       int64     `json:"size"`
	ModifiedAt time.Time `json:"modifiedAt"`
}

type uploadResult struct {
	OriginalName string `json:"originalName"`
	SavedName    string `json:"savedName"`
	Size         int64  `json:"size"`
}

func main() {
	_ = godotenv.Load()

	if err := os.MkdirAll(storageDir, 0o755); err != nil {
		log.Fatalf("failed to create storage dir: %v", err)
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	r := chi.NewRouter()
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	r.Use(chimw.Logger)
	r.Use(chimw.Recoverer)
	r.Use(chimw.Compress(5))

	corsOrigins := []string{"http://localhost:5173", "http://127.0.0.1:5173"}
	if extra := os.Getenv("CORS_ORIGINS"); extra != "" {
		for _, o := range strings.Split(extra, ",") {
			if o = strings.TrimSpace(o); o != "" {
				corsOrigins = append(corsOrigins, o)
			}
		}
	}
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   corsOrigins,
		AllowOriginFunc: func(_ *http.Request, origin string) bool {
			// Allow any LAN origin on the Vite dev port (5173) for convenience.
			return strings.HasSuffix(origin, ":5173")
		},
		AllowedMethods:   []string{"GET", "POST", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Authorization", "Content-Type"},
		ExposedHeaders:   []string{"Content-Disposition"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})

	r.Route("/api", func(api chi.Router) {
		api.Use(basicAuth)
		api.Get("/files", listFiles)
		api.Post("/upload", uploadFiles)
		api.Get("/files/{name}", downloadFile)
		api.Delete("/files/{name}", deleteFile)
	})

	// SPA + static fallback
	spa, err := fs.Sub(embeddedWeb, "web/dist")
	if err != nil {
		log.Fatalf("failed to sub embedded fs: %v", err)
	}
	r.Handle("/*", spaHandler(spa))

	addr := ":" + port
	log.Printf("serveme listening on %s (storage=%s)", addr, storageDir)
	if err := http.ListenAndServe(addr, r); err != nil {
		log.Fatal(err)
	}
}

// basicAuth enforces HTTP Basic auth when env credentials are set.
func basicAuth(next http.Handler) http.Handler {
	user := os.Getenv("BASIC_AUTH_USER")
	pass := os.Getenv("BASIC_AUTH_PASS")
	enabled := user != "" && pass != ""
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !enabled {
			next.ServeHTTP(w, r)
			return
		}
		u, p, ok := r.BasicAuth()
		if !ok || u != user || p != pass {
			w.Header().Set("WWW-Authenticate", `Basic realm="serveme"`)
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func listFiles(w http.ResponseWriter, _ *http.Request) {
	entries, err := os.ReadDir(storageDir)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	out := make([]fileInfo, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		if strings.HasPrefix(e.Name(), ".") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, fileInfo{Name: e.Name(), Size: info.Size(), ModifiedAt: info.ModTime()})
	}
	writeJSON(w, http.StatusOK, out)
}

// safeName ensures we only use the basename and reject traversal/empty values.
func safeName(name string) (string, error) {
	name = filepath.Base(name)
	if name == "" || name == "." || name == ".." || strings.ContainsAny(name, `/\`) {
		return "", errors.New("invalid filename")
	}
	return name, nil
}

// uniquePath returns a non-colliding path inside storageDir, creating the file
// atomically with O_EXCL. Returns the opened *os.File and the saved basename.
func uniquePath(original string) (*os.File, string, error) {
	base, err := safeName(original)
	if err != nil {
		return nil, "", err
	}
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)

	candidate := base
	for i := 0; i < 10_000; i++ {
		p := filepath.Join(storageDir, candidate)
		f, err := os.OpenFile(p, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if err == nil {
			return f, candidate, nil
		}
		if !errors.Is(err, os.ErrExist) {
			return nil, "", err
		}
		candidate = fmt.Sprintf("%s (%d)%s", stem, i+1, ext)
	}
	return nil, "", errors.New("could not allocate unique filename")
}

func uploadFiles(w http.ResponseWriter, r *http.Request) {
	mr, err := r.MultipartReader()
	if err != nil {
		http.Error(w, "expected multipart/form-data: "+err.Error(), http.StatusBadRequest)
		return
	}

	results := make([]uploadResult, 0)
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if part.FormName() != "file" || part.FileName() == "" {
			_ = part.Close()
			continue
		}

		f, savedName, err := uniquePath(part.FileName())
		if err != nil {
			_ = part.Close()
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		n, copyErr := io.Copy(f, part)
		_ = part.Close()
		if cerr := f.Close(); cerr != nil && copyErr == nil {
			copyErr = cerr
		}
		if copyErr != nil {
			_ = os.Remove(filepath.Join(storageDir, savedName))
			http.Error(w, copyErr.Error(), http.StatusInternalServerError)
			return
		}
		results = append(results, uploadResult{
			OriginalName: part.FileName(),
			SavedName:    savedName,
			Size:         n,
		})
	}

	writeJSON(w, http.StatusOK, results)
}

func downloadFile(w http.ResponseWriter, r *http.Request) {
	name, err := safeName(chi.URLParam(r, "name"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	full := filepath.Join(storageDir, name)
	f, err := os.Open(full)
	if err != nil {
		if os.IsNotExist(err) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer f.Close()
	stat, err := f.Stat()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename*=UTF-8''%s`, urlEncode(name)))
	if ct := mime.TypeByExtension(filepath.Ext(name)); ct != "" {
		w.Header().Set("Content-Type", ct)
	} else {
		w.Header().Set("Content-Type", "application/octet-stream")
	}
	http.ServeContent(w, r, name, stat.ModTime(), f)
}

func deleteFile(w http.ResponseWriter, r *http.Request) {
	name, err := safeName(chi.URLParam(r, "name"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	full := filepath.Join(storageDir, name)
	if err := os.Remove(full); err != nil {
		if os.IsNotExist(err) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// urlEncode applies RFC 5987 percent-encoding for filenames in headers.
func urlEncode(s string) string {
	var b strings.Builder
	for _, r := range []byte(s) {
		switch {
		case (r >= 'A' && r <= 'Z') || (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') ||
			r == '-' || r == '_' || r == '.' || r == '~':
			b.WriteByte(r)
		default:
			fmt.Fprintf(&b, "%%%02X", r)
		}
	}
	return b.String()
}

// spaHandler serves embedded SPA assets, falling back to index.html for unknown paths.
func spaHandler(root fs.FS) http.Handler {
	fileServer := http.FileServer(http.FS(root))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := strings.TrimPrefix(r.URL.Path, "/")
		if clean == "" {
			clean = "index.html"
		}
		if _, err := fs.Stat(root, clean); err != nil {
			// fall back to index.html for SPA routes
			data, err := fs.ReadFile(root, "index.html")
			if err != nil {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(data)
			return
		}
		fileServer.ServeHTTP(w, r)
	})
}
