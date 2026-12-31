export type FileSource = "paste" | "drop";
export type FileHandler = (files: File[], source: FileSource) => void;

export function filesIn(data: DataTransfer | null): File[] {
  if (!data || data.types.includes("text/plain")) return [];
  return [...data.files];
}
