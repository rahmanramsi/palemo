import { SidebarTrigger } from "@/components/ui/sidebar";

export const FOLD_BUTTON = "[data-fold-button]";

export function FoldButton() {
  return (
    <SidebarTrigger
      data-fold-button=""
      className="size-8 text-muted-foreground hover:bg-sidebar-accent"
    />
  );
}
