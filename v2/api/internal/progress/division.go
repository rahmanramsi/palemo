package progress

import "time"

const ProjectPointsMax = 20.0

type ProjectOutcome string

const (
	ProjectNotCounted ProjectOutcome = ""
	ProjectOnTime     ProjectOutcome = "on_time"
	ProjectLate       ProjectOutcome = "late"
)

type ProjectDeadline struct {
	Finish       *time.Time
	PassedFinish *time.Time
	SetOn        time.Time
}

func (d ProjectDeadline) CountsAs() *time.Time {
	if d.PassedFinish != nil {
		return d.PassedFinish
	}
	return d.Finish
}

func (d ProjectDeadline) FinishPassed(today time.Time) bool {
	if d.Finish == nil || !d.Finish.Before(today) {
		return false
	}
	pastWhenChosen := d.Finish.Before(d.SetOn)
	return !pastWhenChosen || d.SetOn.Before(today)
}

func (d ProjectDeadline) MoveStaysLate(today time.Time) bool {
	return d.PassedFinish != nil || d.FinishPassed(today)
}

func ProjectOutcomeOf(status string, d ProjectDeadline, completedOn *time.Time, year int, today time.Time) ProjectOutcome {
	deadline := d.CountsAs()
	switch {
	case status == "cancelled" || deadline == nil || deadline.Year() != year:
		return ProjectNotCounted
	case status == "completed":
		if completedOn != nil && !completedOn.After(*deadline) {
			return ProjectOnTime
		}
		return ProjectLate
	case deadline.Before(today):
		return ProjectLate
	}
	return ProjectNotCounted
}

func ProjectPoints(onTime, counted int) float64 {
	if counted <= 0 {
		return 0
	}
	return ProjectPointsMax * float64(onTime) / float64(counted)
}

func DivisionScore(objectiveAverage *float64, onTime, counted int) *float64 {
	if objectiveAverage == nil {
		return nil
	}
	v := *objectiveAverage + ProjectPoints(onTime, counted)
	return &v
}
