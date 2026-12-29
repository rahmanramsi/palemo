//go:build !darwin && !linux

package cli

import "os"

func noEcho(*os.File) (func(), bool) { return nil, false }
