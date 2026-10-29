package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func call(app http.Handler, method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	if method == "POST" || method == "PATCH" {
		request.Header.Set("Content-Type", "application/json")
	}
	for key, value := range headers {
		request.Header.Set(key, value)
	}
	response := httptest.NewRecorder()
	app.ServeHTTP(response, request)
	return response
}
func decodeTask(t *testing.T, response *httptest.ResponseRecorder) Task {
	t.Helper()
	var result struct {
		Task Task `json:"task"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result.Task
}
func decodeTasks(t *testing.T, response *httptest.ResponseRecorder) []Task {
	t.Helper()
	var result struct {
		Tasks []Task `json:"tasks"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result.Tasks
}
func requireStatus(t *testing.T, response *httptest.ResponseRecorder, wanted int) {
	t.Helper()
	if response.Code != wanted {
		t.Fatalf("status %d want %d: %s", response.Code, wanted, response.Body.String())
	}
}
func TestHealthAndReadinessMethods(t *testing.T) {
	app := newApplication(nil, "", nil)
	for _, path := range []string{"/healthz", "/readyz"} {
		response := call(app, "GET", path, "", nil)
		requireStatus(t, response, 200)
		if !strings.Contains(response.Body.String(), `"mode":"server-memory"`) {
			t.Fatal(response.Body.String())
		}
		response = call(app, "HEAD", path, "", nil)
		requireStatus(t, response, 200)
		if response.Body.Len() != 0 {
			t.Fatal("HEAD body")
		}
		response = call(app, "POST", path, "", nil)
		requireStatus(t, response, 405)
		if response.Header().Get("Allow") != "GET, HEAD" {
			t.Fatal("missing Allow")
		}
	}
}
func TestEmbeddedPublicAssetAllowlist(t *testing.T) {
	app := newApplication(nil, "", nil)
	for path, mime := range map[string]string{"/": "text/html", "/app.js": "text/javascript", "/style.css": "text/css"} {
		response := call(app, "GET", path, "", nil)
		requireStatus(t, response, 200)
		if !strings.Contains(response.Header().Get("Content-Type"), mime) || response.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Fatal("missing asset headers")
		}
		response = call(app, "HEAD", path, "", nil)
		requireStatus(t, response, 200)
		if response.Body.Len() != 0 {
			t.Fatal("asset HEAD body")
		}
	}
	for _, path := range []string{"/app.go", "/go.mod", "/main.go", "/public/../app.go", "/assets/missing.js", "/unknown"} {
		requireStatus(t, call(app, "GET", path, "", nil), 404)
	}
}
func TestTaskCRUDTrimsAndPreservesFalse(t *testing.T) {
	app := newApplication(nil, "", nil)
	response := call(app, "POST", "/api/tasks", `{"title":"  A new task  ","completed":false,"tags":[" x ","x"]}`, nil)
	requireStatus(t, response, 201)
	task := decodeTask(t, response)
	if task.Title != "A new task" || task.Completed || len(task.Tags) != 1 || task.Tags[0] != "x" || !uuidPattern.MatchString(task.ID) {
		t.Fatalf("invalid task: %+v", task)
	}
	response = call(app, "PATCH", "/api/tasks/"+task.ID, `{"title":"Updated","completed":true}`, nil)
	requireStatus(t, response, 200)
	if !decodeTask(t, response).Completed {
		t.Fatal("completion was not updated")
	}
	if decodeTasks(t, call(app, "GET", "/api/tasks", "", nil))[0].Title != "Updated" {
		t.Fatal("update missing from list")
	}
	requireStatus(t, call(app, "DELETE", "/api/tasks/"+task.ID, "", nil), 204)
	requireStatus(t, call(app, "DELETE", "/api/tasks/"+task.ID, "", nil), 404)
}
func TestFixturesAreIsolatedAcrossApplications(t *testing.T) {
	first := newApplication(nil, "", nil)
	requireStatus(t, call(first, "POST", "/api/tasks", `{"title":"test"}`, nil), 201)
	if len(decodeTasks(t, call(first, "GET", "/api/tasks", "", nil))) != 3 {
		t.Fatal("created task missing")
	}
	if len(decodeTasks(t, call(newApplication(nil, "", nil), "GET", "/api/tasks", "", nil))) != 2 {
		t.Fatal("fixtures leaked")
	}
}
func TestInvalidTaskInputsAreRejected(t *testing.T) {
	app := newApplication(nil, "", nil)
	for _, body := range []string{`null`, `[]`, `{}`, `{"title":null}`, `{"title":" "}`, `{"title":"` + strings.Repeat("x", 161) + `"}`, `{"title":"x","completed":1}`, `{"title":"x","completed":null}`, `{"title":"x","admin":true}`} {
		requireStatus(t, call(app, "POST", "/api/tasks", body, nil), 400)
	}
}
func TestInvalidTagsAndChecklistsAreRejected(t *testing.T) {
	app := newApplication(nil, "", nil)
	for _, body := range []string{`{"title":"x","tags":null}`, `{"title":"x","tags":[""]}`, `{"title":"x","tags":[1]}`, `{"title":"x","checklist":null}`, `{"title":"x","checklist":[null]}`, `{"title":"x","checklist":[{"id":"a","text":"ok","completed":null}]}`, `{"title":"x","checklist":[{"id":"a","text":"ok","completed":false},{"id":"a","text":"ok","completed":true}]}`} {
		requireStatus(t, call(app, "POST", "/api/tasks", body, nil), 400)
	}
}
func TestChecklistAndPartialPatchArePreserved(t *testing.T) {
	app := newApplication(nil, "", nil)
	response := call(app, "POST", "/api/tasks", `{"title":"test","checklist":[{"id":"a","text":"  Check the API  ","completed":false}]}`, nil)
	requireStatus(t, response, 201)
	task := decodeTask(t, response)
	if task.Checklist[0].Text != "Check the API" {
		t.Fatal("checklist text not normalized")
	}
	response = call(app, "PATCH", "/api/tasks/"+task.ID, `{"completed":false}`, nil)
	requireStatus(t, response, 200)
	if len(decodeTask(t, response).Checklist) != 1 {
		t.Fatal("partial patch cleared checklist")
	}
}
func TestJSONMediaTypeAndUTF8Validation(t *testing.T) {
	app := newApplication(nil, "", nil)
	requireStatus(t, call(app, "POST", "/api/tasks", `{"title":"x"}`, map[string]string{"Content-Type": "text/plain"}), 415)
	for _, body := range []string{"", "{", string([]byte{0xff}), `{"title":NaN}`, `{"title":"x"} {}`} {
		requireStatus(t, call(app, "POST", "/api/tasks", body, nil), 400)
	}
	requireStatus(t, call(app, "POST", "/api/tasks", `{"title":"x"}`, map[string]string{"Content-Type": "application/vnd.example+json"}), 201)
}
func TestDeclaredAndUnknownLengthBodyBounds(t *testing.T) {
	app := newApplication(nil, "", nil)
	for _, known := range []bool{true, false} {
		req := httptest.NewRequest("POST", "/api/tasks", bytes.NewBufferString(strings.Repeat("x", maxBodyBytes+1)))
		req.Header.Set("Content-Type", "application/json")
		if !known {
			req.ContentLength = -1
		}
		response := httptest.NewRecorder()
		app.ServeHTTP(response, req)
		requireStatus(t, response, 413)
	}
	body := `{"title":"boundary"}`
	body += strings.Repeat(" ", maxBodyBytes-len(body))
	req := httptest.NewRequest("POST", "/api/tasks", strings.NewReader(body))
	req.ContentLength = -1
	req.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	app.ServeHTTP(response, req)
	requireStatus(t, response, 201)
}
func TestOriginAndFetchMetadataChecks(t *testing.T) {
	app := newApplication(nil, "", nil)
	for _, headers := range []map[string]string{{"Origin": "https://elsewhere.example"}, {"Origin": "null"}, {"Sec-Fetch-Site": "cross-site"}} {
		requireStatus(t, call(app, "POST", "/api/tasks", `{"title":"bad"}`, headers), 403)
	}
	requireStatus(t, call(app, "POST", "/api/tasks", `{"title":"good"}`, map[string]string{"Origin": "http://example.com"}), 201)
}
func TestPublicOriginBehindHTTPSProxy(t *testing.T) {
	app := newApplication(nil, "https://go.example", nil)
	requireStatus(t, call(app, "POST", "/api/tasks", `{"title":"good"}`, map[string]string{"Origin": "https://go.example"}), 201)
	requireStatus(t, call(app, "POST", "/api/tasks", `{"title":"bad"}`, map[string]string{"Origin": "http://go.example"}), 403)
	requireStatus(t, call(newApplication(nil, "not a URL", nil), "POST", "/api/tasks", `{"title":"bad"}`, map[string]string{"Origin": "https://go.example"}), 503)
}
func TestInvalidAndMissingIDsAndMethods(t *testing.T) {
	app := newApplication(nil, "", nil)
	requireStatus(t, call(app, "PATCH", "/api/tasks/invalid", `{"title":"x"}`, nil), 400)
	requireStatus(t, call(app, "PATCH", "/api/tasks/00000000-0000-0000-0000-000000000000", `{"title":"x"}`, nil), 404)
	response := call(app, "PUT", "/api/tasks", "", nil)
	requireStatus(t, response, 405)
	if !strings.Contains(response.Header().Get("Allow"), "POST") {
		t.Fatal("Allow missing POST")
	}
}

type brokenStore struct{ *TaskStore }

func (brokenStore) List() []Task { panic("private connection information") }

type failedStore struct{ *TaskStore }

func (failedStore) Create(Patch) (Task, error) {
	return Task{}, errors.New("private connection information")
}
func TestErrorsAreSanitized(t *testing.T) {
	for _, app := range []http.Handler{newApplication(brokenStore{}, "", nil), newApplication(failedStore{}, "", nil)} {
		method, body := "GET", ""
		if _, ok := app.(*application).store.(failedStore); ok {
			method = "POST"
			body = `{"title":"x"}`
		}
		response := call(app, method, "/api/tasks", body, nil)
		requireStatus(t, response, 503)
		if strings.Contains(response.Body.String(), "private") || response.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("unsafe error response")
		}
	}
}
func TestStoreDefensiveCopies(t *testing.T) {
	store := newTaskStore()
	snapshot := store.List()
	snapshot[0].Title = "outside"
	snapshot[0].Tags[0] = "outside"
	if store.List()[0].Title == "outside" || store.List()[0].Tags[0] == "outside" {
		t.Fatal("list mutation escaped")
	}
	title := "new"
	tags := []string{"tag"}
	checklist := []ChecklistItem{{ID: "a", Text: "item"}}
	created, err := store.Create(Patch{Title: &title, Tags: &tags, Checklist: &checklist})
	if err != nil {
		t.Fatal(err)
	}
	tags[0] = "outside"
	checklist[0].Text = "outside"
	created.Tags[0] = "outside"
	if store.List()[0].Tags[0] != "tag" || store.List()[0].Checklist[0].Text != "item" {
		t.Fatal("create mutation escaped")
	}
}
func TestConcurrentMutationsKeepValidSnapshots(t *testing.T) {
	store := newTaskStore()
	var workers sync.WaitGroup
	for i := 0; i < 30; i++ {
		workers.Add(1)
		go func(i int) {
			defer workers.Done()
			title := fmt.Sprintf("Concurrent %d", i)
			task, err := store.Create(Patch{Title: &title})
			if err != nil {
				t.Error(err)
				return
			}
			completed := true
			store.Update(task.ID, Patch{Completed: &completed})
			_ = store.List()
		}(i)
	}
	workers.Wait()
	tasks := store.List()
	if len(tasks) != 32 {
		t.Fatalf("tasks: %d", len(tasks))
	}
	ids := map[string]bool{}
	for _, task := range tasks {
		if ids[task.ID] {
			t.Fatal("duplicate id")
		}
		ids[task.ID] = true
	}
}
func TestBoundedReaderHandlesReadFailures(t *testing.T) {
	request := httptest.NewRequest("POST", "/api/tasks", nil)
	request.Body = errorBody{}
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	newApplication(nil, "", nil).ServeHTTP(response, request)
	requireStatus(t, response, 400)
}

type errorBody struct{}

func (errorBody) Read([]byte) (int, error) { return 0, io.ErrUnexpectedEOF }
func (errorBody) Close() error             { return nil }
