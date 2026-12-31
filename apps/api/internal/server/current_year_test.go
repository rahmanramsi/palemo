package server_test

import (
	"time"

	"github.com/palemo/palemo/api/internal/progress"
)

func currentYear() int { return progress.DateOf(time.Now(), progress.Location).Year() }
