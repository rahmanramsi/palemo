import { createFileRoute } from "@tanstack/react-router";

import { AppNotFound } from "@/app/error-pages";

export const Route = createFileRoute("/_app/$")({
  component: AppNotFound,
});
