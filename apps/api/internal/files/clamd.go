package files

import (
	"bufio"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"time"
)

const (
	clamdDialTimeout = 5 * time.Second
	clamdTimeout     = 4 * time.Minute
	clamdChunk       = 64 << 10
	clamdReplyMax    = 4 << 10
)

var errClamdReply = errors.New("files: unexpected clamd reply")

func clamdScan(ctx context.Context, addr string, body io.Reader) (infected bool, err error) {
	network, address := "tcp", addr
	if path, ok := strings.CutPrefix(addr, "unix:"); ok {
		network, address = "unix", path
	}
	d := net.Dialer{Timeout: clamdDialTimeout}
	conn, err := d.DialContext(ctx, network, address)
	if err != nil {
		return false, fmt.Errorf("files: clamd dial: %w", err)
	}
	defer conn.Close()
	deadline := time.Now().Add(clamdTimeout)
	if dl, ok := ctx.Deadline(); ok && dl.Before(deadline) {
		deadline = dl
	}
	_ = conn.SetDeadline(deadline)
	if _, err := conn.Write([]byte("zINSTREAM\x00")); err != nil {
		return false, fmt.Errorf("files: clamd write: %w", err)
	}
	buf := make([]byte, clamdChunk)
	var size [4]byte
	for {
		n, rerr := body.Read(buf)
		if n > 0 {
			binary.BigEndian.PutUint32(size[:], uint32(min(n, clamdChunk))) //nolint:gosec
			if _, err := conn.Write(size[:]); err != nil {
				return false, fmt.Errorf("files: clamd write: %w", err)
			}
			if _, err := conn.Write(buf[:n]); err != nil {
				return false, fmt.Errorf("files: clamd write: %w", err)
			}
		}
		if errors.Is(rerr, io.EOF) {
			break
		}
		if rerr != nil {
			return false, rerr
		}
	}
	if _, err := conn.Write([]byte{0, 0, 0, 0}); err != nil {
		return false, fmt.Errorf("files: clamd write: %w", err)
	}
	reply, err := bufio.NewReader(io.LimitReader(conn, clamdReplyMax)).ReadString(0)
	if err != nil && !errors.Is(err, io.EOF) {
		return false, fmt.Errorf("files: clamd read: %w", err)
	}
	return parseClamdReply(reply)
}

func parseClamdReply(reply string) (bool, error) {
	reply = strings.TrimRight(reply, "\x00\n ")
	switch {
	case strings.HasSuffix(reply, " OK"):
		return false, nil
	case strings.HasSuffix(reply, " FOUND"):
		return true, nil
	}
	return false, errClamdReply
}
