export type BatchGroupId = "vidya" | "cosmo";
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
  vidya: {
    name: "Vidya Batch",
    classes: ["9", "11"],
    tagline: "Class 9 · Class 11",
    palette: ["#ffd27a", "#ff9f43", "#ffe8b0", "#ff6b9a"],
  },
  cosmo: {
    name: "Cosmo Batch",
    classes: ["10", "12"],
    tagline: "Class 10 · Class 12",
    palette: ["#7ee8ff", "#8b7bff", "#c9a7ff", "#5ad1ff"],
  },
};

export const BATCHES: BatchInfo[] = [
  { id: "vidya-nabam", group: "vidya", classLevel: "9", name: "Vidya Nabam", tagline: "Class 9", live: false },
  { id: "vidya-ekadosh", group: "vidya", classLevel: "11", name: "Vidya Ekadosh", tagline: "Class 11", live: true },
  { id: "cosmo-ten", group: "cosmo", classLevel: "10", name: "Cosmo Ten", tagline: "Class 10", live: false },
  { id: "cosmo-twelve", group: "cosmo", classLevel: "12", name: "Cosmo Twelve", tagline: "Class 12", live: false },
];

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
  return BATCHES.find((b) => b.id === id);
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
