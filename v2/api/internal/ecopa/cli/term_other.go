//go:build !darwin && !linux

package cli

import "os"

// noEcho is not supported on this platform: secrets must be piped in.
func noEcho(*os.File) (func(), bool) { return nil, false }
