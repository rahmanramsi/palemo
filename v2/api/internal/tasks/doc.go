// Package tasks is the service layer for tasks (KPI, project and
// standalone) and their checklists (PLAN phase 2, §2b; J-S1, J-S2, J-S4).
// Clients set only todo/in_progress; review/revision/done/rejected belong
// to the phase-3 review gate. Same layering as internal/org. Queries:
// db/queries/tasks.sql, db/queries/checklist.sql.
package tasks
