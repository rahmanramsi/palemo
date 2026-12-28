import { useEffect, useState } from "react";

export function useOpenAfterMount(open: boolean | undefined): { open?: boolean } {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return open === undefined ? {} : { open: mounted && open };
}
