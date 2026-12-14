// Package projects is the service layer for project templates, projects and
// project people (PLAN phase 2, §2b; J-M2, J-V5). Creating a project from a
// template inserts the project, its tasks and their checklist items in one
// transaction (bounded by the template limits). Progress and risk come from
// internal/progress (one aggregate query per page). Same layering as
// internal/org. Queries: db/queries/projects.sql, db/queries/templates.sql.
package projects
