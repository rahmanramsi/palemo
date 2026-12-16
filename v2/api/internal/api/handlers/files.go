package handlers

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"path"
	"strings"
	"time"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/files"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

const FileTransferTimeout = 2 * time.Minute

func (d *Deps) fileSvc() *files.Service {
	if d.Files != nil {
		return d.Files
	}
	s := &files.Service{Store: d.ObjectStore, Logger: d.Logger}
	if d.Config != nil {
		s.Limits = d.Config.Upload
	}
	return s
}

func storedFileOut(name, media string, size int64, sha, status string) gen.StoredFile {
	return gen.StoredFile{Name: name, MediaType: gen.StoredFileMediaType(media), SizeBytes: size, Sha256: sha,
		Status: gen.StoredFileStatus(status), Previewable: status == files.StatusAvailable && files.Previewable(media)}
}

func uploadLimitsOut(s *files.Service, maxFiles int32) gen.UploadLimits {
	return gen.UploadLimits{MaxBytes: s.MaxBytes(), MaxFiles: maxFiles, Extensions: files.Extensions()}
}

func (d *Deps) stageUpload(ctx context.Context, name string, body io.Reader) (files.Staged, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return files.Staged{}, err
	}
	length := int64(-1)
	if r, ok := RequestFrom(ctx); ok {
		length = r.ContentLength
	}
	return d.fileSvc().Stage(ctx, p, files.Upload{Name: name, Body: body, ContentLength: length})
}

func (d *Deps) commitUpload(ctx context.Context, st files.Staged, commit func(ctx context.Context) (any, error)) (any, error) {
	if def, ok := idempotency.DeferredFrom(ctx); ok {
		replayed, err := def.Run(ctx, st.SHA256[:], commit)
		if err != nil || replayed {
			d.fileSvc().Discard(ctx, st)
		}
		return nil, err
	}
	resp, err := commit(ctx)
	if err != nil {
		d.fileSvc().Discard(ctx, st)
		return nil, err
	}
	return resp, nil
}

func fileDisposition(name, media string, inline bool) string {
	ext := strings.ToLower(path.Ext(name))
	if want := files.ExtensionFor(media); ext != want && (media != files.MediaJPEG || ext != ".jpeg") {
		ext = want
	}
	stem := strings.TrimSuffix(name, path.Ext(name))
	v := ContentDisposition(stem, ext)
	if inline && files.Previewable(media) {
		v = "inline" + strings.TrimPrefix(v, "attachment")
	}
	return v
}

type fileBody struct {
	hdr  gen.StoredFileBytesResponseHeaders
	body io.Reader
	size int64
}

func (d *Deps) openFile(ctx context.Context, h files.Head, inline bool) (fileBody, error) {
	dl, err := d.fileSvc().Open(ctx, h)
	if err != nil {
		return fileBody{}, err
	}
	return fileBody{
		hdr: gen.StoredFileBytesResponseHeaders{ContentDisposition: fileDisposition(dl.Name, dl.MediaType, inline),
			XContentTypeOptions: "nosniff", XRequestId: reqctx.RequestID(ctx)},
		body: httpx.ProgressBody(ctx, &abortFileOnError{ReadCloser: dl.Body, ctx: ctx, logger: d.Logger}),
		size: dl.Size,
	}, nil
}

func taskAttachmentFileResponse(media string, f fileBody) (gen.GetTaskAttachmentFileResponseObject, error) {
	switch media {
	case files.MediaJPEG:
		return gen.GetTaskAttachmentFile200ImagejpegResponse{StoredFileBytesImagejpegResponse: gen.StoredFileBytesImagejpegResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaPNG:
		return gen.GetTaskAttachmentFile200ImagepngResponse{StoredFileBytesImagepngResponse: gen.StoredFileBytesImagepngResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaWebP:
		return gen.GetTaskAttachmentFile200ImagewebpResponse{StoredFileBytesImagewebpResponse: gen.StoredFileBytesImagewebpResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaPDF:
		return gen.GetTaskAttachmentFile200ApplicationpdfResponse{StoredFileBytesApplicationpdfResponse: gen.StoredFileBytesApplicationpdfResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaCSV:
		return gen.GetTaskAttachmentFile200TextcsvResponse{StoredFileBytesTextcsvResponse: gen.StoredFileBytesTextcsvResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaDOCX:
		return gen.GetTaskAttachmentFile200ApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse: gen.StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaXLSX:
		return gen.GetTaskAttachmentFile200ApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse: gen.StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaPPTX:
		return gen.GetTaskAttachmentFile200ApplicationvndOpenxmlformatsOfficedocumentPresentationmlPresentationResponse{StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentPresentationmlPresentationResponse: gen.StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentPresentationmlPresentationResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	}
	return nil, apperr.ErrNotFound
}

func evidenceFileResponse(media string, f fileBody) (gen.GetKpiCheckinEvidenceFileResponseObject, error) {
	switch media {
	case files.MediaJPEG:
		return gen.GetKpiCheckinEvidenceFile200ImagejpegResponse{StoredFileBytesImagejpegResponse: gen.StoredFileBytesImagejpegResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaPNG:
		return gen.GetKpiCheckinEvidenceFile200ImagepngResponse{StoredFileBytesImagepngResponse: gen.StoredFileBytesImagepngResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaWebP:
		return gen.GetKpiCheckinEvidenceFile200ImagewebpResponse{StoredFileBytesImagewebpResponse: gen.StoredFileBytesImagewebpResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaPDF:
		return gen.GetKpiCheckinEvidenceFile200ApplicationpdfResponse{StoredFileBytesApplicationpdfResponse: gen.StoredFileBytesApplicationpdfResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaCSV:
		return gen.GetKpiCheckinEvidenceFile200TextcsvResponse{StoredFileBytesTextcsvResponse: gen.StoredFileBytesTextcsvResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaDOCX:
		return gen.GetKpiCheckinEvidenceFile200ApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse: gen.StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentWordprocessingmlDocumentResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaXLSX:
		return gen.GetKpiCheckinEvidenceFile200ApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse: gen.StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentSpreadsheetmlSheetResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	case files.MediaPPTX:
		return gen.GetKpiCheckinEvidenceFile200ApplicationvndOpenxmlformatsOfficedocumentPresentationmlPresentationResponse{StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentPresentationmlPresentationResponse: gen.StoredFileBytesApplicationvndOpenxmlformatsOfficedocumentPresentationmlPresentationResponse{Body: f.body, Headers: f.hdr, ContentLength: f.size}}, nil
	}
	return nil, apperr.ErrNotFound
}

type abortFileOnError struct {
	io.ReadCloser
	ctx    context.Context //nolint:containedctx
	logger *slog.Logger
}

func (a *abortFileOnError) Read(b []byte) (int, error) {
	n, err := a.ReadCloser.Read(b)
	if err != nil && err != io.EOF {
		if a.logger != nil {
			a.logger.WarnContext(a.ctx, "file download aborted", slog.String("error", err.Error()))
		}
		panic(http.ErrAbortHandler)
	}
	return n, err
}

func FileTransferPatterns(basePath string) (uploads, downloads []string) {
	return []string{
		http.MethodPost + " " + basePath + "/tasks/{task_id}/attachments",
		http.MethodPost + " " + basePath + "/kpis/{kpi_id}/checkins/{checkin_id}/evidence/files",
		http.MethodPost + " " + basePath + "/kpis/{kpi_id}/evidence-uploads",
	}, []string{
		http.MethodGet + " " + basePath + "/tasks/{task_id}/attachments/{attachment_id}/file",
		http.MethodGet + " " + basePath + "/kpis/{kpi_id}/checkins/{checkin_id}/evidence/{evidence_id}/file",
	}
}

func FileDeadlines(basePath string) func(http.Handler) http.Handler {
	uploads, downloads := FileTransferPatterns(basePath)
	isUpload := map[string]bool{}
	for _, u := range uploads {
		isUpload[u] = true
	}
	isDownload := map[string]bool{}
	for _, d := range downloads {
		isDownload[d] = true
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch {
			case isUpload[r.Pattern]:
				rc := http.NewResponseController(w)
				now := time.Now()
				_ = rc.SetReadDeadline(now.Add(FileTransferTimeout))
				_ = rc.SetWriteDeadline(now.Add(FileTransferTimeout + 15*time.Second))
			case isDownload[r.Pattern]:
				r = r.WithContext(httpx.WithResponseWriter(r.Context(), w))
			}
			next.ServeHTTP(w, r)
		})
	}
}
