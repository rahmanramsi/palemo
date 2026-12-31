package stack

import (
	"bufio"
	"context"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const (
	memoryTarget = "1200MiB"
	readyTimeout = 30 * time.Second
	stopTimeout  = 40 * time.Second
	kilobyte     = 1024
	megabyte     = 1 << 20
)

type API struct {
	Base    string
	command *exec.Cmd
	exited  chan error
	logPath string
}

func Build(ctx context.Context, root, dir string, profile bool) (string, error) {
	path, err := filepath.Abs(filepath.Join(dir, "palemo-api"))
	if err != nil {
		return "", err
	}
	args := []string{"build", "-trimpath", "-o", path}
	if profile {
		overlay, err := profiled(root, dir)
		if err != nil {
			return "", err
		}
		args = append(args, "-overlay", overlay)
	}
	c := exec.CommandContext(ctx, "go", append(args, "./cmd/api")...) //nolint:gosec
	c.Dir = root
	if out, err := c.CombinedOutput(); err != nil {
		return "", fmt.Errorf("build the API: %w: %s", err, out)
	}
	return path, nil
}

func FreeAddress(ctx context.Context) (string, error) {
	l, err := (&net.ListenConfig{}).Listen(ctx, "tcp", "127.0.0.1:0")
	if err != nil {
		return "", err
	}
	address := l.Addr().String()
	return address, l.Close()
}

func Start(ctx context.Context, binary, address, logPath string, environment []string) (*API, error) {
	log, err := os.Create(logPath) //nolint:gosec
	if err != nil {
		return nil, err
	}
	defer func() { _ = log.Close() }()
	c := exec.Command(binary) //nolint:gosec,noctx
	c.Env = append([]string{"HOME=" + os.Getenv("HOME"), "HTTP_ADDR=" + address, "GOMEMLIMIT=" + memoryTarget, "SHUTDOWN_DRAIN_DELAY=0s"}, environment...)
	c.Stdout, c.Stderr = log, log
	if err := c.Start(); err != nil {
		return nil, err
	}
	a := &API{Base: "http://" + address, command: c, exited: make(chan error, 1), logPath: logPath}
	go func() { a.exited <- c.Wait() }()
	return a, a.ready(ctx)
}

func (a *API) ready(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, readyTimeout)
	defer cancel()
	for {
		if a.Answers(ctx, "/readyz") {
			return nil
		}
		select {
		case err := <-a.exited:
			raw, _ := os.ReadFile(a.logPath)
			return fmt.Errorf("the API stopped at start: %w: %s", err, raw)
		case <-ctx.Done():
			return errors.Join(errors.New("the API did not become ready"), a.Stop())
		case <-time.After(pollEvery):
		}
	}
}

func (a *API) Answers(ctx context.Context, path string) bool {
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, a.Base+path, nil)
	if err != nil {
		return false
	}
	response, err := http.DefaultClient.Do(r)
	if err != nil {
		return false
	}
	defer func() { _ = response.Body.Close() }()
	_, _ = io.Copy(io.Discard, response.Body)
	return response.StatusCode == http.StatusOK
}

func (a *API) Stop() error {
	if err := a.command.Process.Signal(syscall.SIGTERM); err != nil {
		return nil //nolint:nilerr
	}
	select {
	case err := <-a.exited:
		return err
	case <-time.After(stopTimeout):
		return errors.Join(errors.New("the API did not stop in time"), a.command.Process.Kill())
	}
}

type Usage struct {
	MemoryMB   float64
	CPUSeconds float64
}

func (a *API) Usage(ctx context.Context) (Usage, error) {
	out, err := exec.CommandContext(ctx, "ps", "-o", "rss=,time=", "-p", strconv.Itoa(a.command.Process.Pid)).Output() //nolint:gosec
	if err != nil {
		return Usage{}, err
	}
	fields := strings.Fields(string(out))
	if len(fields) != 2 {
		return Usage{}, fmt.Errorf("unexpected ps output %q", out)
	}
	resident, err := strconv.ParseFloat(fields[0], 64)
	if err != nil {
		return Usage{}, err
	}
	seconds := 0.0
	for part := range strings.SplitSeq(fields[1], ":") {
		n, err := strconv.ParseFloat(part, 64)
		if err != nil {
			return Usage{}, err
		}
		seconds = seconds*60 + n
	}
	return Usage{MemoryMB: resident * kilobyte / megabyte, CPUSeconds: seconds}, nil
}

type RuntimeStats struct {
	Message    string    `json:"msg"`
	Time       time.Time `json:"time"`
	Goroutines int       `json:"goroutines"`
	HeapMB     int       `json:"heap_mb"`
	Acquired   int       `json:"db_acquired"`
	Total      int       `json:"db_total"`
	Waits      int64     `json:"db_waits"`
	WaitMS     int64     `json:"db_wait_ms"`
}

func (a *API) RuntimeStats() (stats []RuntimeStats, failures int, err error) {
	f, err := os.Open(a.logPath)
	if err != nil {
		return nil, 0, err
	}
	defer func() { _ = f.Close() }()
	lines := bufio.NewScanner(f)
	lines.Buffer(nil, megabyte)
	for lines.Scan() {
		if strings.Contains(lines.Text(), `"level":"ERROR"`) {
			failures++
		}
		var s RuntimeStats
		if strings.Contains(lines.Text(), `"runtime stats"`) && json.Unmarshal(lines.Bytes(), &s) == nil {
			stats = append(stats, s)
		}
	}
	return stats, failures, lines.Err()
}
