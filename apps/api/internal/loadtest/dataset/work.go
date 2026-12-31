package dataset

import "uuid"

type Work struct {
	Own      []int
	Division []int
	Reviews  []uuid.UUID
	KPIs     []uuid.UUID
}

func (d *Data) OpenTasks(division int) []int {
	var out []int
	for _, i := range d.Divisions[division].Tasks {
		if t := d.Tasks[i]; t.Open() && t.Status != statusReview {
			out = append(out, i)
		}
	}
	return out
}

func (d *Data) WorkOf(user int) Work {
	var w Work
	division := max(d.Users[user].Division, 0)
	w.Division = d.OpenTasks(division)
	for _, i := range w.Division {
		if d.Tasks[i].Assignee == user {
			w.Own = append(w.Own, i)
		}
	}
	for _, i := range d.Divisions[division].Tasks {
		if t := d.Tasks[i]; t.Status == statusReview && t.Assignee != user {
			w.Reviews = append(w.Reviews, d.reviewID(i))
		}
	}
	for _, i := range d.Divisions[division].KPIs {
		if k := d.KPIs[i]; k.PIC == user && k.Year == d.OpenYear() && k.Source == sourceCheckins {
			w.KPIs = append(w.KPIs, k.ID)
		}
	}
	return w
}
