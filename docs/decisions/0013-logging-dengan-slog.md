# 0013. Logging dengan `log/slog`

Status: Diterima

## Konteks

Log harus bisa dikaitkan ke request, tenant, dan aktor tanpa membocorkan header sensitif.

## Keputusan

- Log ditulis dengan `log/slog` dalam format JSON.
- Handler log membaca `request_id`, `tenant_id`, dan `actor_id` dari context.
- Header sensitif diredaksi.
- OpenTelemetry (stabil, dengan bridge `otelslog`) ditunda sampai ada collector.

Alternatif yang tidak dipakai: zerolog dan zap.

## Konsekuensi

- Logging memakai library standar tanpa dependensi tambahan.
