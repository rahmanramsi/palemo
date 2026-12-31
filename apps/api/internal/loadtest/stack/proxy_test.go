package stack_test

import (
	"context"
	"io"
	"net"
	"testing"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/stack"
)

func echo(ctx context.Context, t *testing.T) string {
	t.Helper()
	listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	go func() {
		for {
			c, err := listener.Accept()
			if err != nil {
				return
			}
			go func() { _, _ = io.Copy(c, c); _ = c.Close() }()
		}
	}()
	return listener.Addr().String()
}

func dial(ctx context.Context, t *testing.T, address string) net.Conn {
	t.Helper()
	c, err := (&net.Dialer{}).DialContext(ctx, "tcp", address)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.Close() })
	if err := c.SetDeadline(time.Now().Add(5 * time.Second)); err != nil {
		t.Fatal(err)
	}
	return c
}

func roundTrip(c net.Conn) (time.Duration, error) {
	started := time.Now()
	if _, err := c.Write([]byte("ping")); err != nil {
		return 0, err
	}
	_, err := io.ReadFull(c, make([]byte, 4))
	return time.Since(started), err
}

func TestStaticProxyDelaysCutsAndRecovers(t *testing.T) {
	ctx := t.Context()
	p, err := stack.NewProxy(ctx, echo(ctx, t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = p.Close() })
	c := dial(ctx, t, p.Address())
	if _, err := roundTrip(c); err != nil {
		t.Fatal(err)
	}
	const slow = 80 * time.Millisecond
	p.SetDelay(slow)
	if took, err := roundTrip(c); err != nil || took < slow {
		t.Errorf("slow round trip took %s, %v", took, err)
	}
	p.SetDelay(0)
	p.SetDown(true)
	if _, err := roundTrip(c); err == nil {
		t.Error("an open connection survived the outage")
	}
	if _, err := roundTrip(dial(ctx, t, p.Address())); err == nil {
		t.Error("a new connection worked during the outage")
	}
	p.SetDown(false)
	if _, err := roundTrip(dial(ctx, t, p.Address())); err != nil {
		t.Errorf("after the outage: %v", err)
	}
}
