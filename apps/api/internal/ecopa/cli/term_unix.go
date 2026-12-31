//go:build darwin || linux

package cli

import (
	"os"
	"syscall"
	"unsafe"
)

func noEcho(f *os.File) (restore func(), ok bool) {
	fd := f.Fd()
	var old syscall.Termios
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlGet, uintptr(unsafe.Pointer(&old))); e != 0 { //nolint:gosec
		return nil, false
	}
	n := old
	n.Lflag &^= syscall.ECHO
	n.Lflag |= syscall.ICANON | syscall.ECHONL
	if _, _, e := syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlSet, uintptr(unsafe.Pointer(&n))); e != 0 { //nolint:gosec
		return nil, false
	}
	return func() {
		_, _, _ = syscall.Syscall(syscall.SYS_IOCTL, fd, ioctlSet, uintptr(unsafe.Pointer(&old))) //nolint:gosec
	}, true
}
