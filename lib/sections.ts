// DPP, Quiz and the Question Bank are stored in the existing tests tables
// (tests / test_questions / test_answers / test_attempts), so no new SQL is needed.
// A test's kind is marked by a title prefix:
//   "[DPP] …"   daily practice problem set
//   "[QUIZ] …"  quiz built from the question bank
//   "[BANK] …"  one question-bank question (a published one-question test whose
//               description is a small JSON block with subject, chapter, answer, explanation)
import type { SupabaseClient } from "@supabase/supabase-js";

export type SectionKind = "test" | "dpp" | "quiz" | "bank";
export const PREFIX: Record<Exclude<SectionKind, "test">, string> = { dpp: "[DPP] ", quiz: "[QUIZ] ", bank: "[BANK] " };
export const BUCKET = "test-question-images";

export function kindOf(title: string | null | undefined): SectionKind {
  const t = (title || "").trimStart().toUpperCase();
  if (t.startsWith("[DPP]")) return "dpp";
  if (t.startsWith("[QUIZ]")) return "quiz";
  if (t.startsWith("[BANK]")) return "bank";
  return "test";
}

export function cleanTitle(title: string | null | undefined) {
  return (title || "").replace(/^\s*\[(DPP|QUIZ|BANK)\]\s*/i, "") || "Untitled";
}

export function withPrefix(kind: SectionKind, title: string) {
  const clean = cleanTitle(title).trim();
  return (kind === "test" ? clean : PREFIX[kind] + clean).slice(0, 160);
}

export const KIND_HOME: Record<SectionKind, string> = { test: "/dashboard/tests", dpp: "/dashboard/dpp", quiz: "/dashboard/quiz", bank: "/dashboard/question-bank" };
export const KIND_LABEL: Record<SectionKind, string> = { test: "Practice test", dpp: "DPP", quiz: "Quiz", bank: "Question bank" };

export type Answer = number | number[];
export type BankMeta = { bank: 1; s: string; c: string; d: string; a: Answer; e?: string };

export function parseBankMeta(description: string | null | undefined): BankMeta | null {
  try {
    const m = JSON.parse(description || "") as BankMeta;
    return m && m.bank === 1 && typeof m.s === "string" ? m : null;
  } catch { return null; }
}

export function bankDescription(meta: Omit<BankMeta, "bank">) {
  return JSON.stringify({ bank: 1, ...meta, e: (meta.e || "").slice(0, 1500) || undefined });
}

/** Calendar day in India time, as YYYY-MM-DD. */
export function dayKey(value: string | number | Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

export function prettyDay(key: string) {
  const today = dayKey(Date.now());
  const yesterday = dayKey(Date.now() - 86_400_000);
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return new Date(`${key}T12:00:00+05:30`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** Consecutive India-time days (ending today, or yesterday if nothing yet today) with at least one entry. */
export function dayStreak(dates: string[]) {
  const days = new Set(dates.map(dayKey));
  let cursor = Date.now();
  if (!days.has(dayKey(cursor))) cursor -= 86_400_000;
  let streak = 0;
  while (days.has(dayKey(cursor))) { streak += 1; cursor -= 86_400_000; }
  return streak;
}

export function percent(score: number, total: number) {
  return total > 0 ? Math.round((score / total) * 1000) / 10 : 0;
}

export type TestRow = { id: string; title: string; description: string; created_at: string; duration_minutes: number; published?: boolean };

/** Published (or, for admins, all) tests of one kind, newest first. */
export async function loadTestsOfKind(s: SupabaseClient, kind: Exclude<SectionKind, "test">, opts: { onlyPublished?: boolean } = {}) {
  const rows: TestRow[] = [];
  for (let from = 0; ; from += 1000) {
    let q = s.from("tests").select("id,title,description,created_at,duration_minutes,published").ilike("title", `${PREFIX[kind].trim()}%`);
    if (opts.onlyPublished) q = q.eq("published", true);
    const { data, error } = await q.order("created_at", { ascending: false }).range(from, from + 999);
    if (error) throw error;
    rows.push(...((data || []) as TestRow[]));
    if (!data || data.length < 1000) break;
  }
  return rows.filter((r) => kindOf(r.title) === kind);
}

export type BankItem = {
  testId: string; questionId: string; created_at: string;
  subject: string; chapter: string; difficulty: string;
  prompt: string; options: string[]; question_type: string; image_path: string | null;
  answer: Answer; explanation: string;
};

/** Every question-bank question, joined with its question row. */
export async function loadBank(s: SupabaseClient): Promise<BankItem[]> {
  const tests = await loadTestsOfKind(s, "bank");
  const byId = new Map(tests.map((t) => [t.id, t]));
  const items: BankItem[] = [];
  const ids = tests.map((t) => t.id);
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await s.from("test_questions").select("id,test_id,prompt,options,question_type,image_path").in("test_id", ids.slice(i, i + 100));
    if (error) throw error;
    for (const q of data || []) {
      const t = byId.get(q.test_id); const meta = parseBankMeta(t?.description);
      if (!t || !meta) continue;
      items.push({ testId: t.id, questionId: q.id, created_at: t.created_at, subject: meta.s, chapter: meta.c, difficulty: meta.d || "medium", prompt: q.prompt || "", options: (q.options || []) as string[], question_type: q.question_type || "single_correct", image_path: q.image_path, answer: meta.a, explanation: meta.e || "" });
    }
  }
  return items.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Signed image URLs for many storage paths at once (missing ones are skipped). */
export async function signImages(s: SupabaseClient, paths: (string | null)[]) {
  const list = [...new Set(paths.filter((p): p is string => !!p))];
  const out: Record<string, string> = {};
  for (let i = 0; i < list.length; i += 100) {
    const { data } = await s.storage.from(BUCKET).createSignedUrls(list.slice(i, i + 100), 21600);
    for (const d of data || []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  }
  return out;
}

/** Deletes a test with its images; questions, keys and attempts cascade. */
export async function deleteTestFully(s: SupabaseClient, testId: string) {
  const { data: qs, error } = await s.from("test_questions").select("image_path").eq("test_id", testId);
  if (error) throw error;
  const paths = (qs || []).map((q) => q.image_path).filter((p): p is string => typeof p === "string" && p.length > 0 && p.startsWith(`${testId}/`));
  if (paths.length) await s.storage.from(BUCKET).remove(paths);
  const { data, error: delError } = await s.from("tests").delete().eq("id", testId).select("id");
  if (delError) throw delError;
  if (!data?.length) throw new Error("Not deleted. Check administrator access.");
}

/** Creates and publishes a DPP or quiz from picked question-bank questions. */
export async function createSetFromBank(s: SupabaseClient, input: { kind: "dpp" | "quiz"; title: string; description: string; durationMinutes: number; items: BankItem[] }) {
  const { data: { user } } = await s.auth.getUser();
  if (!user) throw new Error("Please sign in again.");
  if (!input.items.length) throw new Error("Pick at least one question.");
  const { data: test, error } = await s.from("tests").insert({ created_by: user.id, title: withPrefix(input.kind, input.title), description: input.description.trim().slice(0, 2000), published: false, duration_minutes: Math.min(300, Math.max(1, Math.round(input.durationMinutes))) }).select("id").single();
  if (error) throw error;
  try {
    for (const [position, item] of input.items.entries()) {
      let imagePath = item.image_path;
      if (imagePath) {
        const copy = `${test.id}/${position}-${crypto.randomUUID()}.${imagePath.split(".").pop() || "img"}`;
        const { error: copyError } = await s.storage.from(BUCKET).copy(imagePath, copy);
        if (!copyError) imagePath = copy; // otherwise keep sharing the bank image
      }
      const { data: q, error: qError } = await s.from("test_questions").insert({ test_id: test.id, prompt: item.prompt, options: item.options, question_type: item.question_type === "multiple_correct" ? "multiple_correct" : "single_correct", match_left: null, image_path: imagePath, position }).select("id").single();
      if (qError) throw qError;
      const multi = Array.isArray(item.answer);
      const { error: aError } = await s.from("test_answers").insert({ question_id: q.id, correct_option: multi ? null : item.answer, correct_answer: multi ? [...(item.answer as number[])].sort((a, b) => a - b) : item.answer });
      if (aError) throw aError;
    }
    const { error: pubError } = await s.from("tests").update({ published: true }).eq("id", test.id);
    if (pubError) throw pubError;
  } catch (e) {
    await deleteTestFully(s, test.id).catch(() => undefined);
    throw e;
  }
  return test.id as string;
}

export function errorText(e: unknown, fallback: string) {
  if (e instanceof Error) return e.message;
  const m = (e as { message?: string })?.message;
  return m || fallback;
}
