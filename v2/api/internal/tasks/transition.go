package tasks

type MoveKind int

const (
	MoveNone MoveKind = iota
	MoveSet
	MoveSubmit
)

var boardStatuses = []string{StatusTodo, StatusInProgress, StatusReview, StatusDone, StatusRejected}

func PlanStatus(from, to string) MoveKind {
	switch {
	case from == to:
		return MoveNone
	case to == StatusReview:
		return MoveSubmit
	}
	return MoveSet
}

func MoveTargets(from string) []string {
	out := make([]string, 0, len(boardStatuses))
	for _, to := range boardStatuses {
		if PlanStatus(from, to) != MoveNone {
			out = append(out, to)
		}
	}
	return out
}
