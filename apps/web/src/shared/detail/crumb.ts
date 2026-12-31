import type { LinkOptions } from "@tanstack/react-router";
import type { MouseEvent } from "react";

export interface DetailCrumb {
  label: string;
  link: LinkOptions;
  pending?: boolean;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}
