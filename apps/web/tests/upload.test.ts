import { describe, expect, test } from "bun:test";

import {
  acceptAttribute,
  fileExtension,
  formatFileSize,
  precheckUpload,
  problemFromResponse,
  uploadUrl,
} from "../src/shared/lib/upload";

const rules = { max_bytes: 1024, extensions: [".pdf", ".JPG", "png"] };

describe("fileExtension", () => {
  test("returns the lower-cased last extension with its dot", () => {
    expect(fileExtension("Report.Final.PDF")).toBe(".pdf");
    expect(fileExtension("photo.jpeg")).toBe(".jpeg");
  });

  test("ignores names without a usable extension", () => {
    expect(fileExtension("README")).toBe("");
    expect(fileExtension(".env")).toBe("");
    expect(fileExtension("trailing.")).toBe("");
  });
});

describe("acceptAttribute", () => {
  test("normalizes case, dots and duplicates", () => {
    expect(acceptAttribute([".pdf", ".JPG", "png", ".pdf", " "])).toBe(".pdf,.jpg,.png");
  });
});

describe("precheckUpload", () => {
  test("accepts an allowed file within the limit", () => {
    expect(precheckUpload({ name: "a.PDF", size: 1024 }, rules)).toBeNull();
    expect(precheckUpload({ name: "b.png", size: 1 }, rules)).toBeNull();
  });

  test("rejects disallowed types before size", () => {
    expect(precheckUpload({ name: "x.svg", size: 10 }, rules)).toEqual({ kind: "type" });
    expect(precheckUpload({ name: "x.pdf.exe", size: 99999 }, rules)).toEqual({ kind: "type" });
  });

  test("rejects empty and oversized files", () => {
    expect(precheckUpload({ name: "a.pdf", size: 0 }, rules)).toEqual({ kind: "empty" });
    expect(precheckUpload({ name: "a.pdf", size: 1025 }, rules)).toEqual({
      kind: "size",
      maxBytes: 1024,
    });
  });
});

describe("uploadUrl", () => {
  test("encodes the file name as a query parameter", () => {
    expect(uploadUrl("/api/v1/tasks/1/attachments", "laporan akhir #1 & co.pdf")).toBe(
      "/api/v1/tasks/1/attachments?name=laporan%20akhir%20%231%20%26%20co.pdf",
    );
    expect(uploadUrl("/x?y=1", "ä.png")).toBe("/x?y=1&name=%C3%A4.png");
  });
});

describe("problemFromResponse", () => {
  test("reads problem+json bodies like apiFetch", () => {
    const error = problemFromResponse({
      status: 415,
      statusText: "Unsupported Media Type",
      contentType: "application/problem+json; charset=utf-8",
      body: JSON.stringify({
        type: "about:blank",
        title: "File type not allowed",
        code: "file_type_not_allowed",
        request_id: "req-1",
        errors: [{ field: "name", code: "not_allowed", message: "" }, { bad: true }],
      }),
      requestId: "hdr",
      retryAfter: null,
    });
    expect(error.status).toBe(415);
    expect(error.code).toBe("file_type_not_allowed");
    expect(error.requestId).toBe("req-1");
    expect(error.errors).toEqual([{ field: "name", code: "not_allowed", message: "" }]);
  });

  test("falls back to a generic http error for other bodies", () => {
    const error = problemFromResponse({
      status: 502,
      statusText: "Bad Gateway",
      contentType: "text/html",
      body: "<html>",
      requestId: "hdr",
      retryAfter: "5",
    });
    expect(error.code).toBe("http_error");
    expect(error.title).toBe("Bad Gateway");
    expect(error.requestId).toBe("hdr");
    expect(error.retryAfter).toBe(5);
  });

  test("tolerates malformed json", () => {
    const error = problemFromResponse({
      status: 409,
      statusText: "",
      contentType: "application/json",
      body: "{",
      requestId: null,
      retryAfter: null,
    });
    expect(error.code).toBe("http_error");
    expect(error.title).toBe("HTTP 409");
  });
});

describe("formatFileSize", () => {
  test("uses binary steps with locale-aware units", () => {
    expect(formatFileSize("en", 512)).toBe("0.5 kB");
    expect(formatFileSize("en", 3)).toBe("0.1 kB");
    expect(formatFileSize("en", 1536)).toBe("1.5 kB");
    expect(formatFileSize("en", 26_214_400)).toBe("25 MB");
    expect(formatFileSize("id", 1536)).toBe("1,5 kB");
  });
});
