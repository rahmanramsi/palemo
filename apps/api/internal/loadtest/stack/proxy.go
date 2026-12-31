package stack

import (
	"context"
	"io"
	"net"
	"sync"
	"sync/atomic"
	"time"
)

type Proxy struct {
	listener net.Listener
	target   string
	delay    atomic.Int64
	down     atomic.Bool
	mu       sync.Mutex
	open     map[net.Conn]bool
}

const (
	copyBuffer  = 64 << 10
	delayQueue  = 256
	dialTimeout = 5 * time.Second
)

func NewProxy(ctx context.Context, target string) (*Proxy, error) {
	listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	p := &Proxy{listener: listener, target: target, open: map[net.Conn]bool{}}
	go p.accept(ctx)
	return p, nil
}

func (p *Proxy) Address() string { return p.listener.Addr().String() }

func (p *Proxy) Close() error {
	p.SetDown(true)
	return p.listener.Close()
}

func (p *Proxy) SetDelay(d time.Duration) { p.delay.Store(int64(d)) }

func (p *Proxy) SetDown(down bool) {
	p.down.Store(down)
	if !down {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	for c := range p.open {
		_ = c.Close()
	}
}

func (p *Proxy) track(c net.Conn, add bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if add {
		p.open[c] = true
	} else {
		delete(p.open, c)
	}
}

func (p *Proxy) accept(ctx context.Context) {
	for {
		client, err := p.listener.Accept()
		if err != nil {
			return
		}
		if p.down.Load() {
			_ = client.Close()
			continue
		}
		go p.serve(ctx, client)
	}
}

func (p *Proxy) serve(ctx context.Context, client net.Conn) {
	defer func() { _ = client.Close() }()
	server, err := (&net.Dialer{Timeout: dialTimeout}).DialContext(ctx, "tcp", p.target)
	if err != nil {
		return
	}
	defer func() { _ = server.Close() }()
	p.track(client, true)
	p.track(server, true)
	defer p.track(client, false)
	defer p.track(server, false)
	if p.down.Load() {
		return
	}
	done := make(chan struct{}, 2)
	go func() { p.delayed(server, client); done <- struct{}{} }()
	go func() { _, _ = io.Copy(client, server); done <- struct{}{} }()
	<-done
}

type piece struct {
	due  time.Time
	data []byte
}

func (p *Proxy) delayed(to io.Writer, from io.Reader) {
	queue := make(chan piece, delayQueue)
	go func() {
		defer close(queue)
		for {
			buffer := make([]byte, copyBuffer)
			n, err := from.Read(buffer)
			if n > 0 {
				queue <- piece{due: time.Now().Add(time.Duration(p.delay.Load())), data: buffer[:n]}
			}
			if err != nil {
				return
			}
		}
	}()
	failed := false
	for next := range queue {
		if failed {
			continue
		}
		time.Sleep(time.Until(next.due))
		_, err := to.Write(next.data)
		failed = err != nil
	}
}
