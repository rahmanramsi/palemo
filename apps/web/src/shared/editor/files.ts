export type FileSource = "paste" | "drop";
export type FileHandler = (files: File[], source: FileSource) => void;

export const carriesFiles = (data: DataTransfer | null): boolean =>
  data?.types.includes("Files") === true;

function hasTextOfItsOwn(data: DataTransfer, files: readonly File[]): boolean {
  if (!data.types.includes("text/plain")) return false;
  const names = new Set(files.map((file) => file.name));
  return data
    .getData("text/plain")
    .split(/\r\n?|\n/)
    .some((line) => line.trim() !== "" && !names.has(line.trim().split("/").at(-1) ?? ""));
}

export function filesIn(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files = [...data.files];
  return files.length === 0 || hasTextOfItsOwn(data, files) ? [] : files;
}

export function takeFiles(
  event: { preventDefault: () => void },
  data: DataTransfer | null,
  source: FileSource,
  onFiles: FileHandler | undefined,
): boolean {
  const files = onFiles || source === "drop" ? filesIn(data) : [];
  if (files.length === 0) return false;
  event.preventDefault();
  onFiles?.(files, source);
  return true;
}
