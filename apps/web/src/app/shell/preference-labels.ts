import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { MonitorIcon, MoonIcon, SunIcon, type LucideIcon } from "lucide-react";

import type { ThemeMode } from "@/app/preferences-storage";

export const themeLabels: Record<ThemeMode, MessageDescriptor> = {
  light: msg`Light`,
  dark: msg`Dark`,
  system: msg`System`,
};

export const themeIcons: Record<ThemeMode, LucideIcon> = {
  light: SunIcon,
  dark: MoonIcon,
  system: MonitorIcon,
};
