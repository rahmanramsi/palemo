package drive

import (
	"math/rand/v2"
	"testing"
	"time"
)

func TestStaticEveryWaitEndsAtEveryRate(t *testing.T) {
	t.Parallel()
	random := rand.New(rand.NewPCG(1, 2)) //nolint:gosec
	for _, rate := range []float64{1, 3, 7, 10} {
		for range 20_000 {
			work := random.ExpFloat64() * 120
			total, steps := time.Duration(0), 0
			for rest := work; rest > 0; steps++ {
				if steps > 5000 {
					t.Fatalf("rate %g: waiting for %g seconds of work never ends", rate, work)
				}
				var step time.Duration
				step, rest = pace(rest, rate)
				total += step
			}
			if want := time.Duration(work / rate * float64(time.Second)); (total - want).Abs() > time.Microsecond {
				t.Fatalf("rate %g: waited %s for %s", rate, total, want)
			}
		}
	}
}
