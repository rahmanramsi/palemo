import { Outlet } from "@tanstack/react-router";

import { ShellStateProvider } from "../../src/app/shell/shell-state";

export function ShellOutlet() {
  return (
    <ShellStateProvider>
      <Outlet />
    </ShellStateProvider>
  );
}
