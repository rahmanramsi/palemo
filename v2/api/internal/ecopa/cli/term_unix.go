//go:build darwin || linux

package cli

import (
	"os"
	"syscall"
	"unsafe"
)

// noEcho turns terminal echo off on f and returns a restore function.
// ok=false when f is not a terminal (pipe, file): nothing is changed.
func noEcho(f *os.File) (restore func(), ok bool) {
	fd := f.Fd()
	var old syscall.Termios
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlGet, uintptr(unsafe.Pointer(&old))); e != 0 { //nolint:gosec // ioctl on a valid fd
		return nil, false
	}
	n := old
	n.Lflag &^= syscall.ECHO
	n.Lflag |= syscall.ICANON | syscall.ECHONL
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlSet, uintptr(unsafe.Pointer(&n))); e != 0 { //nolint:gosec // ioctl on a valid fd
		return nil, false
	}
	return func() {
		_, _, _ = syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlSet, uintptr(unsafe.Pointer(&old))) //nolint:gosec // restore
	}, true
}
