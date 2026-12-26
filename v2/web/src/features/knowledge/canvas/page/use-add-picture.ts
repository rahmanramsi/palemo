import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";

import { isProblem } from "@/api/client";
import { toast } from "@/components/ui/toast-manager";
import {
  isPictureType,
  storePicture,
  type StoredPicture,
} from "@/features/knowledge/canvas/page/picture-upload";
import { showErrorToast } from "@/shared/async/action-error-toast";

export function useAddPicture(knowledgeId: string): (file: File) => Promise<StoredPicture | null> {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  return async (file: File) => {
    if (!isPictureType(file.type)) {
      toast.add({ type: "error", title: t`Use a PNG, JPEG, GIF or WebP picture` });
      return null;
    }
    try {
      return await storePicture(knowledgeId, file);
    } catch (e) {
      const unreadable = e instanceof DOMException || isProblem(e, "file_type_not_allowed", 415);
      if (unreadable) toast.add({ type: "error", title: t`Picture can’t be read` });
      else showErrorToast(i18n, e);
      return null;
    }
  };
}
