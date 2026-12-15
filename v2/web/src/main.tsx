import "@/app/zod-config";
import "@/styles/globals.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { preloadProblemMessages } from "@/api/problem-messages";
import { App } from "@/app/App";
import { installErrorReporter } from "@/app/error-reporter";

installErrorReporter();

const container = document.getElementById("root");
if (!container) throw new Error("Root element #root not found");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

preloadProblemMessages();
