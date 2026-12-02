export type BatchGroupId = "stella" | "vidya";
export type BatchClass = "9" | "10" | "11" | "12";
export type BoardId = "wb" | "cbse" | "icse";

export type BatchInfo = {
  id: string;
  group: BatchGroupId;
  classLevel: BatchClass;
  name: string;
  tagline: string;
  /** Only this batch has content right now. Others show "launching soon". */
  live: boolean;
};

export const BATCH_GROUPS: Record<BatchGroupId, { name: string; classes: BatchClass[]; tagline: string; palette: string[] }> = {
  stella: {
    name: "Stella Batch",
    classes: ["9", "10"],
    tagline: "Class 9 · Class 10",
    palette: ["#7ee8ff", "#8b7bff", "#c9a7ff", "#5ad1ff"],
  },
  vidya: {
    name: "Vidya Batch",
    classes: ["11", "12"],
    tagline: "Class 11 · Class 12",
    palette: ["#ffd27a", "#ff9f43", "#ffe8b0", "#ff6b9a"],
  },
};

export const BATCHES: BatchInfo[] = [
  { id: "stella-luminara", group: "stella", classLevel: "9", name: "Stella Luminara", tagline: "Class 9", live: false },
  { id: "stella-aestheria", group: "stella", classLevel: "10", name: "Stella Aestheria", tagline: "Class 10", live: false },
  { id: "vidya-ekadosh", group: "vidya", classLevel: "11", name: "Vidya Akadosh", tagline: "Class 11", live: true },
  { id: "vidya-aurora", group: "vidya", classLevel: "12", name: "Vidya Aurora", tagline: "Class 12", live: false },
];

/** Batch names by class, for admin screens and labels. */
export const BATCH_NAME_BY_CLASS: Record<BatchClass, string> = { "9": "Stella Luminara", "10": "Stella Aestheria", "11": "Vidya Akadosh", "12": "Vidya Aurora" };

/** Old batch ids saved in students' browsers before the rename. */
const LEGACY_IDS: Record<string, string> = { "vidya-nabam": "stella-luminara", "cosmo-ten": "stella-aestheria", "cosmo-twelve": "vidya-aurora" };

export function boardsFor(classLevel: BatchClass): { id: BoardId; name: string; full: string }[] {
  const senior = classLevel === "11" || classLevel === "12";
  return [
    { id: "wb", name: "WB Board", full: senior ? "WBCHSE · West Bengal Council" : "WBBSE · West Bengal Board" },
    { id: "cbse", name: "CBSE", full: "Central Board of Secondary Education" },
    { id: "icse", name: senior ? "ISC" : "ICSE", full: "CISCE · Council for the Indian School Certificate" },
  ];
}

export function findBatch(group: string, classLevel: string): BatchInfo | undefined {
  return BATCHES.find((b) => b.group === group && b.classLevel === classLevel);
}

export function batchById(id: string | null | undefined): BatchInfo | undefined {
  const real = id && LEGACY_IDS[id] ? LEGACY_IDS[id] : id;
  return BATCHES.find((b) => b.id === real);
}

export const BATCH_KEY = "studastra-batch";

export type SavedBatch = { batch: string; board: BoardId };

export function readSavedBatch(): SavedBatch | null {
  try {
    const raw = localStorage.getItem(BATCH_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as SavedBatch;
    return batchById(v.batch) ? v : null;
  } catch {
    return null;
  }
}

export function saveBatch(v: SavedBatch) {
  try { localStorage.setItem(BATCH_KEY, JSON.stringify(v)); } catch { /* ignore */ }
}
