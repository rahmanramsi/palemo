import { Kbd } from "@/components/ui/kbd";

export function PrimaryShortcutKey() {
  return (
    <Kbd aria-hidden="true" className="bg-black/20 text-primary-foreground pointer-coarse:hidden">
      E
    </Kbd>
  );
}
