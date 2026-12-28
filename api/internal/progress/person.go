package progress

import "math"

const (
	PersonKPICapPercent    = 100.0
	PersonKPIFloorPercent  = 0.0
	PointsPerOnTimeProject = 5.0
	PersonScoreMax         = PersonKPICapPercent + ProjectPointsMax
)

const floatNoiseScale = 1e6

func Round1(x float64) float64 {
	withoutFloatNoise := math.Round(x*floatNoiseScale) / floatNoiseScale
	const avoidsNegativeZero = 0
	return math.Round(withoutFloatNoise*10)/10 + avoidsNegativeZero
}

func PersonKPICounted(achievement *float64, unfilledCountsAsZero bool) *float64 {
	if achievement == nil {
		if !unfilledCountsAsZero {
			return nil
		}
		zero := 0.0
		return &zero
	}
	v := max(PersonKPIFloorPercent, min(PersonKPICapPercent, *achievement))
	return &v
}

func WithUnfilledPeriodsAsZero(achievement *float64, filled, unfilled int) *float64 {
	if achievement == nil || unfilled <= 0 {
		return achievement
	}
	v := *achievement * float64(filled) / float64(filled+unfilled)
	return &v
}

func PersonKPIAverage(counted []*float64) *float64 {
	var sum float64
	n := 0
	for _, c := range counted {
		if c != nil {
			sum += *c
			n++
		}
	}
	if n == 0 {
		return nil
	}
	v := sum / float64(n)
	return &v
}

func PersonProjectPoints(onTime int) float64 {
	return min(ProjectPointsMax, PointsPerOnTimeProject*float64(max(0, onTime)))
}

func PersonScore(kpiAverage *float64, onTime int) *float64 {
	if kpiAverage == nil {
		return nil
	}
	v := *kpiAverage + PersonProjectPoints(onTime)
	return &v
}
