// Package objectives is the service layer for division objectives, their
// KPIs, KPI weights and objective people (PLAN phase 2, §2b Q8–Q12; J-V0,
// J-V0b, J-V5). Same layering as internal/org: handlers decode/validate and
// call a Service method; the service authorizes (authz.Require with
// Resource{DivisionID, PastYear, IsPIC}), runs in the tenant transaction
// (Service.InTx = handlers.Deps.InTx), applies the rules, records the audit
// event in the same transaction and returns domain values. Achievement and
// risk come from internal/progress (one aggregate query per page).
// Queries: db/queries/objectives.sql, db/queries/kpis.sql.
package objectives
