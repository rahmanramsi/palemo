import { Component, type ErrorInfo, type ReactNode } from "react";

import { ErrorFallback } from "@/app/error-pages";
import { reportError } from "@/app/error-reporter";

interface State {
  error: unknown;
}

/**
 * Last-resort boundary around the router (errors outside route boundaries, e.g. in the shell's
 * providers). Route errors are handled by the router's errorComponent + defaultOnCatch.
 */
export class GlobalErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error: error ?? new Error("Unknown error") };
  }

  override componentDidCatch(error: unknown, _info: ErrorInfo): void {
    reportError(error);
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <ErrorFallback error={this.state.error} onRetry={() => this.setState({ error: null })} />
      );
    }
    return this.props.children;
  }
}
