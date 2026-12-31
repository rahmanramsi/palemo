import { Node } from "@tiptap/core";

import {
  cleanAlt,
  isPictureName,
  pictureSize,
} from "@/features/knowledge/document/editor/canonical";

export type PictureStore = {
  begin: (source: string) => void;
};

export type PictureOptions = {
  documentId: string;
  mediaBase: string;
  pictures?: PictureStore;
};

export const isTakeableSource = (source: string): boolean =>
  /^data:image\/(?:png|jpe?g|gif|webp)[;,]/i.test(source) || /^\/(?![/\\])/.test(source);

export function localSource(source: string, origin: string): string {
  return source.startsWith(`${origin}/`) ? source.slice(origin.length) : source;
}

export const pictureNode = ({ documentId, mediaBase, pictures }: PictureOptions) =>
  Node.create({
    name: "image",
    group: "block",
    atom: true,
    draggable: true,
    addAttributes: () => ({
      name: { default: null, rendered: false },
      alt: { default: null, rendered: false },
      width: { default: null, rendered: false },
      height: { default: null, rendered: false },
      source: { default: null, rendered: false },
    }),
    parseHTML: () => [
      {
        tag: "img",
        getAttrs: (element) => {
          const size = pictureSize(element.getAttribute("width"), element.getAttribute("height"));
          const alt = cleanAlt(element.getAttribute("alt"));
          const name = element.getAttribute("data-name");
          const isOwn = element.getAttribute("data-document") === documentId;
          if (isOwn && isPictureName(name)) return { name, alt, ...size };
          const source =
            element.getAttribute("data-source") ??
            localSource(element.getAttribute("src") ?? "", globalThis.location?.origin ?? "");
          return pictures && (element.hasAttribute("data-source") || isTakeableSource(source))
            ? { source, alt, ...size }
            : false;
        },
      },
    ],
    renderHTML: ({ node }) => {
      const { name, alt, width, height, source } = node.attrs;
      return [
        "img",
        {
          "data-document": documentId,
          "data-name": name as string | null,
          "data-source": source as string | null,
          src: name ? `${mediaBase}${name as string}` : null,
          alt: (alt as string | null) ?? "",
          width: width as number | null,
          height: height as number | null,
        },
      ];
    },
    addNodeView: () => (props) => {
      const { name, alt, width, height, source } = props.node.attrs;
      if (name) {
        const picture = document.createElement("img");
        picture.src = `${mediaBase}${name as string}`;
        picture.alt = (alt as string | null) ?? "";
        picture.decoding = "async";
        if (width && height) {
          picture.loading = "lazy";
          picture.width = width as number;
          picture.height = height as number;
          picture.style.aspectRatio = `${width as number} / ${height as number}`;
        }
        return { dom: picture };
      }
      const waiting = document.createElement("div");
      waiting.className = "doc-picture-waiting";
      waiting.setAttribute("role", "img");
      waiting.setAttribute("aria-busy", "true");
      waiting.setAttribute("aria-label", (alt as string | null) ?? "");
      if (width && height) {
        waiting.style.width = `${width as number}px`;
        waiting.style.aspectRatio = `${width as number} / ${height as number}`;
      }
      if (typeof source === "string") pictures?.begin(source);
      return { dom: waiting };
    },
  });
