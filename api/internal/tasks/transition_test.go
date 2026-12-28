package tasks

import (
	"slices"
	"testing"
)

func TestMoveTargets(t *testing.T) {
	t.Parallel()
	for _, from := range boardStatuses {
		want := slices.DeleteFunc(slices.Clone(boardStatuses), func(s string) bool { return s == from })
		if got := MoveTargets(from); !slices.Equal(got, want) {
			t.Errorf("MoveTargets(%s) = %v, want %v", from, got, want)
		}
	}
	cases := []struct {
		from, to string
		want     MoveKind
	}{
		{StatusTodo, StatusReview, MoveSubmit},
		{StatusDone, StatusReview, MoveSubmit},
		{StatusRejected, StatusReview, MoveSubmit},
		{StatusReview, StatusTodo, MoveSet},
		{StatusReview, StatusDone, MoveSet},
		{StatusDone, StatusTodo, MoveSet},
		{StatusRejected, StatusInProgress, MoveSet},
		{StatusTodo, StatusRejected, MoveSet},
		{StatusReview, StatusReview, MoveNone},
		{StatusBacklog, StatusReview, MoveSubmit},
		{StatusBlocked, StatusReview, MoveSubmit},
		{StatusReview, StatusBacklog, MoveSet},
		{StatusReview, StatusBlocked, MoveSet},
		{StatusBlocked, StatusDone, MoveSet},
		{StatusBacklog, StatusBacklog, MoveNone},
	}
	if got := MoveTargets(StatusTodo); !slices.Equal(got, []string{StatusBacklog, StatusInProgress, StatusReview, StatusBlocked, StatusDone, StatusRejected}) {
		t.Errorf("MoveTargets(todo) = %v", got)
	}
	for _, c := range cases {
		if got := PlanStatus(c.from, c.to); got != c.want {
			t.Errorf("PlanStatus(%s, %s) = %v, want %v", c.from, c.to, got, c.want)
		}
	}
}
