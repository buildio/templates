package browser

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/chromedp/cdproto/runtime"
	"github.com/chromedp/chromedp"
)

var baseURL string

var httpClient = &http.Client{Timeout: 10 * time.Second}

func TestMain(m *testing.M) {
	baseURL = strings.TrimRight(os.Getenv("BASE_URL"), "/")
	var server *exec.Cmd
	var serverLog bytes.Buffer
	var outputDir string
	if baseURL == "" {
		root, err := filepath.Abs("../..")
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		outputDir, err = os.MkdirTemp("", "go-example-browser-")
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		binary := filepath.Join(outputDir, "server")
		build := exec.Command("go", "build", "-o", binary, ".")
		build.Dir = root
		build.Stdout = os.Stdout
		build.Stderr = os.Stderr
		if err = build.Run(); err != nil {
			_ = os.RemoveAll(outputDir)
			os.Exit(1)
		}
		listener, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			_ = os.RemoveAll(outputDir)
			os.Exit(1)
		}
		address := listener.Addr().String()
		_ = listener.Close()
		_, port, _ := net.SplitHostPort(address)
		baseURL = "http://" + address
		server = exec.Command(binary)
		server.Env = append(os.Environ(), "HOST=127.0.0.1", "PORT="+port, "PUBLIC_ORIGIN="+baseURL)
		server.Stdout = &serverLog
		server.Stderr = &serverLog
		if err = server.Start(); err != nil {
			fmt.Fprintln(os.Stderr, err)
			_ = os.RemoveAll(outputDir)
			os.Exit(1)
		}
		deadline := time.Now().Add(20 * time.Second)
		ready := false
		for time.Now().Before(deadline) {
			response, err := httpClient.Get(baseURL + "/readyz")
			if err == nil {
				_ = response.Body.Close()
				if response.StatusCode == 200 {
					ready = true
					break
				}
			}
			time.Sleep(50 * time.Millisecond)
		}
		if !ready {
			_ = server.Process.Kill()
			_ = server.Wait()
			fmt.Fprintln(os.Stderr, "Go server failed readiness:", serverLog.String())
			_ = os.RemoveAll(outputDir)
			os.Exit(1)
		}
	}
	code := m.Run()
	if server != nil {
		_ = server.Process.Signal(os.Interrupt)
		exited := make(chan error, 1)
		go func() { exited <- server.Wait() }()
		select {
		case <-exited:
		case <-time.After(10 * time.Second):
			_ = server.Process.Kill()
			<-exited
		}
		_ = os.RemoveAll(outputDir)
	}
	os.Exit(code)
}

func browser(t *testing.T) (context.Context, func()) {
	t.Helper()
	options := append([]chromedp.ExecAllocatorOption{}, chromedp.DefaultExecAllocatorOptions[:]...)
	if path := os.Getenv("BROWSER_PATH"); path != "" {
		options = append(options, chromedp.ExecPath(path))
	}
	if os.Geteuid() == 0 {
		options = append(options, chromedp.NoSandbox)
	}
	allocator, stopAllocator := chromedp.NewExecAllocator(context.Background(), options...)
	ctx, stopBrowser := chromedp.NewContext(allocator)
	ctx, timeout := context.WithTimeout(ctx, 30*time.Second)
	var mu sync.Mutex
	var errors []string
	listenErr := chromedp.Listen(ctx, func(event any) {
		if exception, ok := event.(*runtime.EventExceptionThrown); ok {
			mu.Lock()
			errors = append(errors, exception.ExceptionDetails.Text)
			mu.Unlock()
		}
	})
	cleanup := func() {
		timeout()
		stopBrowser()
		stopAllocator()
		mu.Lock()
		defer mu.Unlock()
		if len(errors) > 0 {
			t.Errorf("browser page errors: %v", errors)
		}
	}
	if listenErr != nil {
		cleanup()
		t.Fatal(listenErr)
	}
	return ctx, cleanup
}
func js(value string) string { encoded, _ := json.Marshal(value); return string(encoded) }
func row(title string) string {
	return `Array.from(document.querySelectorAll('#tasks > li')).find(row => row.querySelector('.task-title')?.textContent === ` + js(title) + `)`
}
func waitIdle() chromedp.Action[chromedp.Void] {
	return chromedp.Poll[chromedp.Void](`document.querySelector('#new-task') && !document.querySelector('#new-task').disabled`)
}
func act(ctx context.Context, t *testing.T, actions ...chromedp.Action[chromedp.Void]) {
	t.Helper()
	if err := chromedp.Do(ctx, actions...); err != nil {
		t.Fatal(err)
	}
}
func TestPageAndAssetHandling(t *testing.T) {
	ctx, close := browser(t)
	defer close()
	act(ctx, t, chromedp.Navigate(baseURL), chromedp.WaitVisible("h1"), waitIdle())
	heading, err := chromedp.Run(ctx, chromedp.Text("h1"))
	if err != nil {
		t.Fatal(err)
	}
	status, err := chromedp.Run(ctx, chromedp.TextContent("#error"))
	if err != nil {
		t.Fatal(err)
	}
	if heading != "Go + net/http" || status != "" {
		t.Fatalf("heading=%q error=%q", heading, status)
	}
	response, err := httpClient.Get(baseURL + "/assets/missing.js")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != 404 {
		t.Fatalf("missing asset status %d", response.StatusCode)
	}
}
func TestTaskCRUDPersistsAcrossReload(t *testing.T) {
	ctx, close := browser(t)
	defer close()
	id := make([]byte, 12)
	if _, err := rand.Read(id); err != nil {
		t.Fatal(err)
	}
	title := "Go browser task " + hex.EncodeToString(id)
	edited := title + " edited"
	defer cleanTasks(t, title, edited)
	act(ctx, t, chromedp.Navigate(baseURL), chromedp.WaitVisible("#new-task"), waitIdle(), chromedp.SetValue("#new-task", title), chromedp.Click("#create-task button"), chromedp.Poll[chromedp.Void](`Boolean(`+row(title)+`)`), waitIdle())
	act(ctx, t, chromedp.Evaluate[chromedp.Void](`Array.from((`+row(title)+`).querySelectorAll('button')).find(button => button.textContent === 'Edit').click()`), chromedp.WaitVisible(".edit-task input"), chromedp.SetValue(".edit-task input", edited), chromedp.Click(".edit-task button[type=submit]"), chromedp.Poll[chromedp.Void](`Boolean(`+row(edited)+`)`), waitIdle())
	act(ctx, t, chromedp.Evaluate[chromedp.Void](`(`+row(edited)+`).querySelector('input[type=checkbox]').click()`), chromedp.Poll[chromedp.Void](`Boolean((`+row(edited)+`)?.querySelector('input[type=checkbox]').checked)`), waitIdle(), chromedp.Reload(), chromedp.Poll[chromedp.Void](`Boolean((`+row(edited)+`)?.querySelector('input[type=checkbox]').checked)`), waitIdle())
	act(ctx, t, chromedp.Evaluate[chromedp.Void](`Array.from((`+row(edited)+`).querySelectorAll('button')).find(button => button.textContent === 'Delete').click()`), chromedp.Poll[chromedp.Void](`!(`+row(edited)+`)`), waitIdle())
}
func cleanTasks(t *testing.T, titles ...string) {
	t.Helper()
	response, err := httpClient.Get(baseURL + "/api/tasks")
	if err != nil {
		t.Error(err)
		return
	}
	defer response.Body.Close()
	var data struct {
		Tasks []struct{ ID, Title string } `json:"tasks"`
	}
	if response.StatusCode != 200 {
		t.Errorf("cleanup list status %d", response.StatusCode)
		return
	}
	if err = json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&data); err != nil {
		t.Error(err)
		return
	}
	for _, task := range data.Tasks {
		for _, title := range titles {
			if task.Title == title {
				request, _ := http.NewRequest("DELETE", baseURL+"/api/tasks/"+task.ID, nil)
				result, err := httpClient.Do(request)
				if err != nil {
					t.Error(err)
					continue
				}
				_ = result.Body.Close()
				if result.StatusCode != 204 && result.StatusCode != 404 {
					t.Errorf("cleanup delete status %d", result.StatusCode)
				}
			}
		}
	}
}
