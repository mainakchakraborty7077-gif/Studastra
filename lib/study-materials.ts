import { BATCH_NAME_BY_CLASS } from "@/lib/batches";

export const STUDY_MATERIALS_BUCKET = "study-materials";
export const MATERIAL_CLASSES = ["9", "10", "11", "12"] as const;
export const MATERIAL_SUBJECTS = ["Physics", "Chemistry", "Mathematics", "Biology"] as const;
export type MaterialClass = (typeof MATERIAL_CLASSES)[number];
export type MaterialSubject = (typeof MATERIAL_SUBJECTS)[number];

/** Bucket limit set in supabase/study_materials.sql. */
export const MAX_MATERIAL_SIZE = 500 * 1024 * 1024;

export const SUBJECT_ICON: Record<MaterialSubject, string> = {
  Physics: "⚛️",
  Chemistry: "🧪",
  Mathematics: "📐",
  Biology: "🧬",
};

export const MATERIAL_SELECT =
  "id,title,description,class_level,subject,chapter,file_path,file_name,file_type,file_size,published,created_at";

export type StudyMaterial = {
  id: string;
  title: string;
  description: string;
  class_level: MaterialClass;
  subject: MaterialSubject;
  chapter: string;
  file_path: string;
  file_name: string;
  file_type: string;
  file_size: number;
  published: boolean;
  created_at: string;
};

export function classLabel(c: MaterialClass) {
  return `Class ${c} · ${BATCH_NAME_BY_CLASS[c]}`;
}

export type FileKind = "image" | "pdf" | "video" | "audio" | "doc" | "slides" | "sheet" | "archive" | "text" | "other";

export function fileKind(type: string, name: string): FileKind {
  const t = (type || "").toLowerCase();
  const ext = extensionOf(name);
  if (t.startsWith("image/") || ["jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "heic", "heif"].includes(ext)) return "image";
  if (t === "application/pdf" || ext === "pdf") return "pdf";
  if (t.startsWith("video/") || ["mp4", "webm", "mov", "mkv", "avi", "m4v", "3gp"].includes(ext)) return "video";
  if (t.startsWith("audio/") || ["mp3", "wav", "m4a", "aac", "ogg", "flac"].includes(ext)) return "audio";
  if (["doc", "docx", "odt", "rtf"].includes(ext)) return "doc";
  if (["ppt", "pptx", "odp", "key"].includes(ext)) return "slides";
  if (["xls", "xlsx", "ods", "csv"].includes(ext)) return "sheet";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "archive";
  if (t.startsWith("text/") || ["txt", "md"].includes(ext)) return "text";
  return "other";
}

export const KIND_ICON: Record<FileKind, string> = {
  image: "🖼️", pdf: "📕", video: "🎬", audio: "🎧", doc: "📄", slides: "📊", sheet: "📈", archive: "🗜️", text: "📝", other: "📎",
};

export function extensionOf(name: string) {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}

/** "chapter-3_notes.pdf" → "chapter 3 notes" */
export function titleFromFileName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) || "Study material";
}

export function prettySize(bytes: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
