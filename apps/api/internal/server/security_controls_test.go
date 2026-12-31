package server_test

import (
	"io"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/idempotency"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/api/internal/server"
)

const (
	ctNaturallyIdempotent = "repeating it ends in the same state"
	ctServerToServer      = "called by Ecopa without a session; replays are recognized by delivery id or jti"
)

var ctRepeatableWithoutKey = map[string]string{
	"devLogin":                  "development build only",
	"logout":                    ctNaturallyIdempotent,
	"logoutAll":                 ctNaturallyIdempotent,
	"updateMe":                  ctNaturallyIdempotent,
	"previewObjectiveImport":    "a dry run changes nothing",
	"deleteDivisionMember":      ctNaturallyIdempotent,
	"deleteLabel":               ctNaturallyIdempotent,
	"deleteObjective":           ctNaturallyIdempotent,
	"deleteKpi":                 ctNaturallyIdempotent,
	"deleteProject":             ctNaturallyIdempotent,
	"deleteTask":                ctNaturallyIdempotent,
	"deleteTaskComment":         ctNaturallyIdempotent,
	"deleteKnowledgeComment":    ctNaturallyIdempotent,
	"revokeUserSessions":        ctNaturallyIdempotent,
	"deleteKpiCheckinEvidence":  ctNaturallyIdempotent,
	"deleteTaskAttachment":      ctNaturallyIdempotent,
	"followTask":                ctNaturallyIdempotent,
	"unfollowTask":              ctNaturallyIdempotent,
	"addTaskFollower":           ctNaturallyIdempotent,
	"removeTaskFollower":        ctNaturallyIdempotent,
	"markMyNotificationsRead":   ctNaturallyIdempotent,
	"markMyNotificationsUnread": ctNaturallyIdempotent,
	"archiveMyNotifications":    ctNaturallyIdempotent,
	"unarchiveMyNotifications":  ctNaturallyIdempotent,
	"undoMyNotifications":       "the undo token works once",
	"moveMyPin":                 ctNaturallyIdempotent,
	"deleteMyPin":               ctNaturallyIdempotent,
	"deleteMySnooze":            ctNaturallyIdempotent,
	"recordKnowledgeOpen":       ctNaturallyIdempotent,
	"reportClientError":         "telemetry: a repeated report is one more log line",
	"ecopaWebhook":              ctServerToServer,
	"oidcBackchannelLogout":     ctServerToServer,
	"putEcopaApiToken":          ctNaturallyIdempotent,
	"deleteEcopaApiToken":       ctNaturallyIdempotent,
}

func ctMutation(op server.SpecOperation) bool { return !strings.HasPrefix(op.Pattern, "GET ") }

func TestStaticEveryMutationIsSafeToRepeat(t *testing.T) {
	t.Parallel()
	unused := maps.Clone(ctRepeatableWithoutKey)
	for _, op := range server.SpecOperations(t) {
		if !ctMutation(op) || op.IdempotencyKey || op.IfMatch {
			continue
		}
		if _, known := ctRepeatableWithoutKey[op.ID]; !known {
			t.Errorf("%s has neither Idempotency-Key nor If-Match: add one, or a reason to ctRepeatableWithoutKey", op.ID)
		}
		delete(unused, op.ID)
	}
	for op := range unused {
		t.Errorf("ctRepeatableWithoutKey lists %s, which needs no exemption", op)
	}
}

var ctRateClasses = map[string]string{
	"login":        "devLogin",
	"telemetry":    "reportClientError",
	"stream":       "openEventStream",
	"sso":          "getEcopaOnboarding createEcopaWorkspace",
	"sso_redirect": "ecopaLoginRedirect",
	"sso_callback": "ecopaLoginCallback",
	"webhook":      "ecopaWebhook",
	"oidc_logout":  "oidcBackchannelLogout",
	"comment":      "createTaskComment updateTaskComment createKnowledgeComment createKnowledgeCommentReply updateKnowledgeComment",
	"upload": `createTaskAttachment createKpiCheckinEvidenceFile createKpiEvidenceUpload addKnowledgeDocumentMedia importKnowledge
		putKnowledgeDocument`,
	"search": "search listMentionCandidates",
	"expensive": `getDashboardOverview getDashboardDivision getDashboardWorkload listDivisionPersonalScores getGoalTree
		previewObjectiveImport commitObjectiveImport getObjectiveImportTemplate exportObjectives`,
	"none": "getLivez getReadyz",
	"default": `logout logoutAll getMe updateMe getAuthConfig getTenant updateTenant listDivisions createDivision getDivision updateDivision
		archiveDivision unarchiveDivision listDivisionMembers putDivisionMember deleteDivisionMember getDivisionMissionSummary listDivisionActivity
		listTeams createTeam getTeam updateTeam setTeamMembers listUsers createUser getUser updateUser revokeUserSessions listPeople listShareTargets
		listAuditEvents getAuditEvent getEcopaIntegration putEcopaApiToken deleteEcopaApiToken runEcopaReconcile listEcopaReconcileRuns
		getPersonalScore setPersonalScore unlockPersonalScore checkPersonalScore
		listMyReviews getReview updateReviewNotes decideReview undoReviewDecision
		listMyTimeEntries getMyActiveTimeEntry startTimer stopTimer
		listMyNotifications getMyUnreadNotificationCount getMyActualsToFillCount markMyNotificationsRead markMyNotificationsUnread
		archiveMyNotifications unarchiveMyNotifications bulkMyNotifications unfollowArchiveMyNotifications undoMyNotifications
		listMySnoozes getMySnooze snoozeMyTask returnMySnooze deleteMySnooze listMyPins createMyPin moveMyPin deleteMyPin
		listMyAssignedTasks moveMyAssignedTask undoMyAssignedTaskMove
		listObjectives createObjective getObjective updateObjective deleteObjective setObjectivePeople setObjectiveKpiWeights listObjectiveKpis
		listObjectiveActivity listKpis createKpi getKpi updateKpi deleteKpi listKpiActivity listKpiCheckins upsertKpiCheckin updateKpiCheckin
		deleteKpiCheckin listKpiCheckinFeedback createKpiCheckinFeedback listKpiCheckinEvidence createKpiCheckinEvidenceLink
		deleteKpiCheckinEvidence getKpiCheckinEvidenceFile
		listProjects createProject getProject updateProject deleteProject setProjectPeople listProjectActivity getProjectTimeline
		listBoardColumns replaceBoardColumns listDivisionLabels createLabel updateLabel deleteLabel
		listRecurringSeries createRecurringSeries getRecurringSeries updateRecurringSeries endRecurringSeries
		listTasks getTaskBoard createTask getTask getTaskByKey updateTask deleteTask restoreTask submitTask moveTask setTaskLabels archiveTask unarchiveTask
		listTaskActivity listTaskFeed listTaskComments deleteTaskComment listTaskCommentRevisions listTaskAttachments getTaskAttachmentFile
		deleteTaskAttachment getTaskFollow followTask unfollowTask listTaskFollowers addTaskFollower removeTaskFollower
		listKnowledge createKnowledge getKnowledge updateKnowledge deleteKnowledge listRecentKnowledge recordKnowledgeOpen listSharedKnowledge
		listKnowledgeActivity listKnowledgeComments deleteKnowledgeComment resolveKnowledgeComment reopenKnowledgeComment
		getKnowledgeDocument getKnowledgeDocumentContent putKnowledgeDocumentContent getKnowledgeDocumentMedia listKnowledgeDocumentVersions
		createKnowledgeDocumentVersion getKnowledgeDocumentVersion getKnowledgeDocumentVersionFile getKnowledgeDocumentVersionOriginal
		getKnowledgeDocumentVersionContent getKnowledgeDocumentVersionMedia restoreKnowledgeDocumentVersion closeKnowledgeEditor`,
}

var ctSearchClassWithQuery = []string{"listPeople", "listUsers", "listKnowledge", "listSharedKnowledge", "listTasks", "getTaskBoard", "listShareTargets",
	"listMyAssignedTasks", "getProjectTimeline"}

const (
	ctMaxBody      = 1 << 20
	ctDefaultLimit = 64 << 10
)

var ctBodyLimits = map[string]int64{
	"reportClientError":            16 << 10,
	"oidcBackchannelLogout":        16 << 10,
	"ecopaWebhook":                 1 << 20,
	"createTask":                   512 << 10,
	"putKnowledgeDocumentContent":  32 << 20,
	"putKnowledgeDocument":         50 << 20,
	"importKnowledge":              50 << 20,
	"addKnowledgeDocumentMedia":    20 << 20,
	"previewObjectiveImport":       10 << 20,
	"commitObjectiveImport":        10 << 20,
	"createTaskAttachment":         25 << 20,
	"createKpiCheckinEvidenceFile": 25 << 20,
	"createKpiEvidenceUpload":      25 << 20,
}

type ctCrashingAPI struct{ gen.StrictServerInterface }

type ctZeros struct{}

func (ctZeros) Read(p []byte) (int, error) { clear(p); return len(p), nil }

func TestControlsOnEveryOperation(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	h, err := server.NewHandler(server.Options{Logger: slog.New(slog.DiscardHandler), DB: m.f.db.App, MaxBodyBytes: ctMaxBody,
		API: ctCrashingAPI{}, Sessions: m.f.sess, Idempotency: &idempotency.Service{Pool: m.f.db.App}, Limiter: ratelimit.New(ratelimit.Options{})})
	if err != nil {
		t.Fatal(err)
	}
	classOf := map[string]string{}
	for class, ops := range ctRateClasses {
		for op := range strings.FieldsSeq(ops) {
			if prev, twice := classOf[op]; twice {
				t.Errorf("%s is listed in the rate classes %s and %s", op, prev, class)
			}
			classOf[op] = class
		}
	}
	rows, cases := mxRows(), dsCases()
	unusedLimits := maps.Clone(ctBodyLimits)
	for _, op := range server.SpecOperations(t) {
		row := rows[op.ID]
		build, _ := mxBuilder(op.ID, row, cases)
		if build == nil {
			t.Errorf("%s has no request in mxRows", op.ID)
			continue
		}
		who := max(slices.Index(mxOutcomes(t, op.ID, row.expect), "ok"), 0)
		r := capture(t, build(m, m.sets["denied"], m.actors[mxActorNames[who]]))
		want, listed := classOf[op.ID]
		if !listed {
			t.Errorf("%s has no rate limit class in ctRateClasses", op.ID)
		}
		delete(classOf, op.ID)

		answer := do(h, r.fresh(nil))
		mxCheckHeaders(t, op.ID, answer)
		if class, _, _ := strings.Cut(answer.Header().Get("RateLimit-Policy"), ";"); class != want && (want != "none" || class != "") {
			t.Errorf("%s is limited in class %q, want %q", op.ID, class, want)
		}
		if pol, ok := authz.Policies[op.ID]; ok && pol.Auth != authz.AuthNone && op.ID != "openEventStream" {
			m.checkCrash(op.ID, answer)
		}
		if !ctMutation(op) {
			continue
		}
		foreignSite := do(h, r.fresh(func(h http.Header) {
			h.Set("Sec-Fetch-Site", "cross-site")
			h.Set("Origin", "https://evil.example.test")
		}))
		serverToServer := op.ID == "ecopaWebhook" || op.ID == "oidcBackchannelLogout"
		if blocked := foreignSite.Code == http.StatusForbidden && strings.Contains(foreignSite.Body.String(), httpx.CodeCrossOriginBlocked); blocked == serverToServer {
			t.Errorf("%s from another site = %d %s", op.ID, foreignSite.Code, clip(foreignSite.Body.String()))
		}
		if !op.HasBody {
			continue
		}
		limit, special := ctBodyLimits[op.ID]
		if !special {
			limit = ctDefaultLimit
		}
		delete(unusedLimits, op.ID)
		tooLarge := func(declared int64) *http.Request {
			big := r.fresh(nil)
			big.Body, big.ContentLength = io.NopCloser(io.LimitReader(ctZeros{}, limit+1)), declared
			return big
		}
		if rw := do(h, tooLarge(limit+1)); rw.Code != http.StatusRequestEntityTooLarge {
			t.Errorf("%s with a body of %d bytes = %d, want 413; body %s", op.ID, limit+1, rw.Code, clip(rw.Body.String()))
		}
		if atLimit := do(h, func() *http.Request { x := r.fresh(nil); x.ContentLength = limit; return x }()); atLimit.Code == http.StatusRequestEntityTooLarge {
			t.Errorf("%s refuses a body of exactly %d bytes: the limit is lower than ctBodyLimits says", op.ID, limit)
		}
	}
	for op, class := range classOf {
		t.Errorf("ctRateClasses lists %s (%s), which is not in openapi.yaml", op, class)
	}
	for op := range unusedLimits {
		t.Errorf("ctBodyLimits lists %s, which has no body", op)
	}
}

var ctCrashDetails = regexp.MustCompile(`nil pointer|runtime error|goroutine|panic|\.go:\d`)

func (m *mxWorld) checkCrash(op string, rw *httptest.ResponseRecorder) {
	m.tt.Helper()
	if rw.Code != http.StatusInternalServerError {
		m.tt.Errorf("%s with a crashing handler = %d, want 500; body %s", op, rw.Code, clip(rw.Body.String()))
	}
	if found := ctCrashDetails.FindString(rw.Body.String()); found != "" {
		m.tt.Errorf("%s: the answer to a crash shows %q", op, found)
	}
	m.checkResponse(op, rw)
}

func TestSearchQueriesUseTheSearchLimit(t *testing.T) {
	t.Parallel()
	m := newMatrixWorld(t)
	h, err := server.NewHandler(server.Options{Logger: slog.New(slog.DiscardHandler), DB: m.f.db.App, MaxBodyBytes: ctMaxBody,
		API: ctCrashingAPI{}, Sessions: m.f.sess, Idempotency: &idempotency.Service{Pool: m.f.db.App}, Limiter: ratelimit.New(ratelimit.Options{})})
	if err != nil {
		t.Fatal(err)
	}
	rows, cases := mxRows(), dsCases()
	for _, op := range ctSearchClassWithQuery {
		build, _ := mxBuilder(op, rows[op], cases)
		r := build(m, m.sets["admin"], m.actors["admin"])
		q := r.URL.Query()
		q.Set("q", "x")
		r.URL.RawQuery = q.Encode()
		if policy := do(h, r).Header().Get("RateLimit-Policy"); !strings.HasPrefix(policy, "search;") {
			t.Errorf("%s with q is limited by %q, want the search class", op, policy)
		}
		again := build(m, m.sets["admin"], m.actors["admin"])
		again.URL.RawQuery = r.URL.RawQuery
		if policy := do(h, again).Header().Get("RateLimit-Policy"); !strings.HasPrefix(policy, "default;") {
			t.Errorf("%s with the same q again is limited by %q, want the default class", op, policy)
		}
	}
}
