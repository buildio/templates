package main

import (
	"bytes"
	"crypto/rand"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const maxBodyBytes = 64 * 1024

//go:embed public/index.html public/app.js public/style.css
var assets embed.FS

var uuidPattern = regexp.MustCompile(`(?i)^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)

type ChecklistItem struct {
	ID        string `json:"id"`
	Text      string `json:"text"`
	Completed bool   `json:"completed"`
}

type Task struct {
	ID        string          `json:"id"`
	Title     string          `json:"title"`
	Completed bool            `json:"completed"`
	Tags      []string        `json:"tags"`
	Checklist []ChecklistItem `json:"checklist"`
	CreatedAt string          `json:"createdAt"`
	UpdatedAt string          `json:"updatedAt"`
}

type Patch struct {
	Title     *string
	Completed *bool
	Tags      *[]string
	Checklist *[]ChecklistItem
}

type TaskStore struct {
	mu    sync.RWMutex
	tasks []Task
}

func stamp() string { return time.Now().UTC().Format("2006-01-02T15:04:05.000Z") }
func cloneTask(task Task) Task {
	task.Tags = append([]string{}, task.Tags...)
	task.Checklist = append([]ChecklistItem{}, task.Checklist...)
	return task
}
func newTaskStore() *TaskStore {
	now := stamp()
	return &TaskStore{tasks: []Task{
		{ID: "76135c37-6071-4a23-a467-62efa9acd301", Title: "Run the Go example", Tags: []string{"go"}, Checklist: []ChecklistItem{}, CreatedAt: now, UpdatedAt: now},
		{ID: "76135c37-6071-4a23-a467-62efa9acd302", Title: "Inspect the task API", Completed: true, Tags: []string{}, Checklist: []ChecklistItem{}, CreatedAt: now, UpdatedAt: now},
	}}
}
func (store *TaskStore) List() []Task {
	store.mu.RLock()
	defer store.mu.RUnlock()
	tasks := make([]Task, len(store.tasks))
	for i, task := range store.tasks {
		tasks[i] = cloneTask(task)
	}
	return tasks
}
func (store *TaskStore) Create(patch Patch) (Task, error) {
	id := make([]byte, 16)
	if _, err := rand.Read(id); err != nil {
		return Task{}, err
	}
	id[6] = id[6]&0x0f | 0x40
	id[8] = id[8]&0x3f | 0x80
	now := stamp()
	task := Task{ID: fmt.Sprintf("%x-%x-%x-%x-%x", id[:4], id[4:6], id[6:8], id[8:10], id[10:]), Tags: []string{}, Checklist: []ChecklistItem{}, CreatedAt: now, UpdatedAt: now}
	applyPatch(&task, patch)
	store.mu.Lock()
	defer store.mu.Unlock()
	store.tasks = append([]Task{task}, store.tasks...)
	return cloneTask(task), nil
}
func applyPatch(task *Task, patch Patch) {
	if patch.Title != nil {
		task.Title = *patch.Title
	}
	if patch.Completed != nil {
		task.Completed = *patch.Completed
	}
	if patch.Tags != nil {
		task.Tags = append([]string{}, (*patch.Tags)...)
	}
	if patch.Checklist != nil {
		task.Checklist = append([]ChecklistItem{}, (*patch.Checklist)...)
	}
}
func (store *TaskStore) Update(id string, patch Patch) (Task, bool) {
	store.mu.Lock()
	defer store.mu.Unlock()
	for i := range store.tasks {
		if store.tasks[i].ID == id {
			applyPatch(&store.tasks[i], patch)
			store.tasks[i].UpdatedAt = stamp()
			return cloneTask(store.tasks[i]), true
		}
	}
	return Task{}, false
}
func (store *TaskStore) Remove(id string) bool {
	store.mu.Lock()
	defer store.mu.Unlock()
	for i, task := range store.tasks {
		if task.ID == id {
			store.tasks = append(store.tasks[:i], store.tasks[i+1:]...)
			return true
		}
	}
	return false
}

type httpProblem struct {
	status  int
	message string
}

func (p *httpProblem) Error() string           { return p.message }
func problem(status int, message string) error { return &httpProblem{status, message} }
func input(message string) error               { return problem(http.StatusBadRequest, message) }
func validText(value json.RawMessage, label string, limit int) (string, error) {
	var text string
	if bytes.Equal(bytes.TrimSpace(value), []byte("null")) || json.Unmarshal(value, &text) != nil {
		return "", input(label + " must be a string.")
	}
	text = strings.TrimSpace(text)
	if text == "" || utf8.RuneCountInString(text) > limit {
		return "", input(fmt.Sprintf("%s must contain 1–%d characters.", label, limit))
	}
	return text, nil
}
func parsePatch(raw []byte, create bool) (Patch, error) {
	var values map[string]json.RawMessage
	if !utf8.Valid(raw) || json.Unmarshal(raw, &values) != nil || values == nil {
		return Patch{}, input("The body must contain a JSON object in valid UTF-8.")
	}
	if len(values) == 0 {
		return Patch{}, input("Provide at least one task field.")
	}
	for key := range values {
		if key != "title" && key != "completed" && key != "tags" && key != "checklist" {
			return Patch{}, input("Unknown task field.")
		}
	}
	if create {
		if _, ok := values["title"]; !ok {
			return Patch{}, input("Title is required.")
		}
	}
	patch := Patch{}
	if value, ok := values["title"]; ok {
		text, err := validText(value, "Title", 160)
		if err != nil {
			return Patch{}, err
		}
		patch.Title = &text
	}
	if value, ok := values["completed"]; ok {
		var b bool
		if bytes.Equal(bytes.TrimSpace(value), []byte("null")) || json.Unmarshal(value, &b) != nil {
			return Patch{}, input("Completed must be a boolean.")
		}
		patch.Completed = &b
	}
	if value, ok := values["tags"]; ok {
		var items []json.RawMessage
		if json.Unmarshal(value, &items) != nil || items == nil || len(items) > 10 {
			return Patch{}, input("Provide at most 10 tags.")
		}
		tags := []string{}
		seen := map[string]bool{}
		for _, item := range items {
			tag, err := validText(item, "Tag", 32)
			if err != nil {
				return Patch{}, err
			}
			if !seen[tag] {
				tags = append(tags, tag)
				seen[tag] = true
			}
		}
		patch.Tags = &tags
	}
	if value, ok := values["checklist"]; ok {
		var items []map[string]json.RawMessage
		if json.Unmarshal(value, &items) != nil || items == nil || len(items) > 20 {
			return Patch{}, input("Provide at most 20 checklist items.")
		}
		checklist := []ChecklistItem{}
		seen := map[string]bool{}
		for _, item := range items {
			if len(item) != 3 {
				return Patch{}, input("Checklist items need id, text, and completed.")
			}
			for key := range item {
				if key != "id" && key != "text" && key != "completed" {
					return Patch{}, input("Unknown checklist field.")
				}
			}
			id, err := validText(item["id"], "Checklist ID", 80)
			if err != nil {
				return Patch{}, err
			}
			text, err := validText(item["text"], "Checklist text", 160)
			if err != nil {
				return Patch{}, err
			}
			var completed bool
			if bytes.Equal(bytes.TrimSpace(item["completed"]), []byte("null")) || json.Unmarshal(item["completed"], &completed) != nil {
				return Patch{}, input("Checklist completion must be a boolean.")
			}
			if seen[id] {
				return Patch{}, input("Checklist IDs must be unique.")
			}
			seen[id] = true
			checklist = append(checklist, ChecklistItem{ID: id, Text: text, Completed: completed})
		}
		patch.Checklist = &checklist
	}
	return patch, nil
}

func readPatch(w http.ResponseWriter, r *http.Request, create bool) (Patch, error) {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || (media != "application/json" && !(strings.HasPrefix(media, "application/") && strings.HasSuffix(media, "+json"))) {
		return Patch{}, problem(415, "Send an application/json request body.")
	}
	body := http.MaxBytesReader(w, r.Body, maxBodyBytes)
	defer body.Close()
	raw, err := io.ReadAll(body)
	if err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			return Patch{}, problem(413, "Request body exceeds 64 KiB.")
		}
		return Patch{}, input("Unable to read the request body.")
	}
	return parsePatch(raw, create)
}
func originOf(value string) (string, error) {
	u, err := url.Parse(value)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" {
		return "", input("Invalid origin.")
	}
	host := strings.ToLower(u.Hostname())
	if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	port := u.Port()
	if port != "" && !((u.Scheme == "http" && port == "80") || (u.Scheme == "https" && port == "443")) {
		host += ":" + port
	}
	return u.Scheme + "://" + host, nil
}
func assertOrigin(r *http.Request, configured string) error {
	if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		return problem(403, "Cross-origin writes are not allowed.")
	}
	origin, hasOrigin := r.Header["Origin"]
	if !hasOrigin {
		return nil
	}
	expected := configured
	if expected == "" {
		scheme := "http"
		if r.TLS != nil {
			scheme = "https"
		}
		expected = scheme + "://" + r.Host
	}
	wanted, err := originOf(expected)
	if err != nil {
		return problem(503, "Check the PUBLIC_ORIGIN server configuration.")
	}
	if len(origin) != 1 {
		return problem(403, "Cross-origin writes are not allowed.")
	}
	actual, err := originOf(origin[0])
	if err != nil || actual != wanted {
		return problem(403, "Cross-origin writes are not allowed.")
	}
	return nil
}

type taskRepository interface {
	List() []Task
	Create(Patch) (Task, error)
	Update(string, Patch) (Task, bool)
	Remove(string) bool
}
type application struct {
	store  taskRepository
	origin string
	logger *log.Logger
}

func newApplication(store taskRepository, origin string, logger *log.Logger) http.Handler {
	if store == nil {
		store = newTaskStore()
	}
	if logger == nil {
		logger = log.New(io.Discard, "", 0)
	}
	return &application{store: store, origin: origin, logger: logger}
}
func jsonResponse(w http.ResponseWriter, status int, value any) {
	// Marshal before committing headers, so encoding errors cannot produce a partial success.
	data, err := json.Marshal(value)
	if err != nil {
		status = 503
		data = []byte(`{"error":"Service unavailable. Check the server configuration."}`)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(append(data, '\n'))
}
func writeProblem(w http.ResponseWriter, err error) {
	var p *httpProblem
	if errors.As(err, &p) {
		jsonResponse(w, p.status, map[string]string{"error": p.message})
		return
	}
	jsonResponse(w, 503, map[string]string{"error": "Service unavailable. Check the server configuration."})
}

type responseStatus struct {
	http.ResponseWriter
	status  int
	written bool
}

func (w *responseStatus) WriteHeader(status int) {
	if !w.written {
		w.status = status
		w.written = true
		w.ResponseWriter.WriteHeader(status)
	}
}
func (w *responseStatus) Write(data []byte) (int, error) {
	if !w.written {
		w.WriteHeader(200)
	}
	return w.ResponseWriter.Write(data)
}
func (app *application) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	recorder := &responseStatus{ResponseWriter: w, status: 200}
	recorder.Header().Set("Cache-Control", "no-store")
	recorder.Header().Set("X-Content-Type-Options", "nosniff")
	defer func() {
		if recover() != nil {
			app.logger.Printf("request failed: internal server error")
			if !recorder.written {
				writeProblem(recorder, errors.New("internal"))
			}
		}
		app.logger.Printf("%s %s %d", r.Method, r.URL.EscapedPath(), recorder.status)
	}()
	app.route(recorder, r)
}
func allow(w http.ResponseWriter, r *http.Request, methods ...string) bool {
	for _, method := range methods {
		if r.Method == method {
			return true
		}
	}
	w.Header().Set("Allow", strings.Join(methods, ", "))
	writeProblem(w, problem(405, "Method not allowed."))
	return false
}
func (app *application) route(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Path
	if path == "/healthz" || path == "/readyz" {
		if !allow(w, r, "GET", "HEAD") {
			return
		}
		status := "ok"
		if path == "/readyz" {
			status = "ready"
		}
		if r.Method == "HEAD" {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(200)
			return
		}
		jsonResponse(w, 200, map[string]string{"status": status, "example": "go", "mode": "server-memory"})
		return
	}
	public := map[string]struct{ name, mime string }{"/": {"index.html", "text/html; charset=utf-8"}, "/app.js": {"app.js", "text/javascript; charset=utf-8"}, "/style.css": {"style.css", "text/css; charset=utf-8"}}
	if file, ok := public[path]; ok {
		if !allow(w, r, "GET", "HEAD") {
			return
		}
		data, err := assets.ReadFile("public/" + file.name)
		if err != nil {
			writeProblem(w, err)
			return
		}
		w.Header().Set("Content-Type", file.mime)
		w.Header().Set("Content-Length", fmt.Sprint(len(data)))
		w.WriteHeader(200)
		if r.Method != "HEAD" {
			_, _ = w.Write(data)
		}
		return
	}
	if path == "/api/tasks" {
		if !allow(w, r, "GET", "HEAD", "POST") {
			return
		}
		if r.Method == "GET" || r.Method == "HEAD" {
			if r.Method == "HEAD" {
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.WriteHeader(200)
				return
			}
			jsonResponse(w, 200, map[string]any{"tasks": app.store.List()})
			return
		}
		if err := assertOrigin(r, app.origin); err != nil {
			writeProblem(w, err)
			return
		}
		patch, err := readPatch(w, r, true)
		if err != nil {
			writeProblem(w, err)
			return
		}
		task, err := app.store.Create(patch)
		if err != nil {
			writeProblem(w, err)
			return
		}
		jsonResponse(w, 201, map[string]Task{"task": task})
		return
	}
	if strings.HasPrefix(path, "/api/tasks/") && !strings.Contains(strings.TrimPrefix(path, "/api/tasks/"), "/") {
		if !allow(w, r, "PATCH", "DELETE") {
			return
		}
		if err := assertOrigin(r, app.origin); err != nil {
			writeProblem(w, err)
			return
		}
		id := strings.TrimPrefix(path, "/api/tasks/")
		if !uuidPattern.MatchString(id) {
			writeProblem(w, input("Invalid task ID."))
			return
		}
		if r.Method == "DELETE" {
			if !app.store.Remove(id) {
				writeProblem(w, problem(404, "Task not found."))
				return
			}
			w.WriteHeader(204)
			return
		}
		patch, err := readPatch(w, r, false)
		if err != nil {
			writeProblem(w, err)
			return
		}
		task, ok := app.store.Update(id, patch)
		if !ok {
			writeProblem(w, problem(404, "Task not found."))
			return
		}
		jsonResponse(w, 200, map[string]Task{"task": task})
		return
	}
	writeProblem(w, problem(404, "Route not found."))
}
