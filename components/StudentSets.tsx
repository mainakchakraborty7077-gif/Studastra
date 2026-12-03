"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock3, Flame, ListChecks, Target } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import StudentFrame from "@/components/StudentFrame";
import { cleanTitle, dayKey, dayStreak, errorText, loadTestsOfKind, percent, prettyDay, type TestRow } from "@/lib/sections";

type Attempt = { id: string; test_id: string; score: number; total: number; completed_at: string };

// Student list of DPPs (grouped by date, with streak) or quizzes. Each opens on the
// existing exam screen (/dashboard/tests/[id]) which grades instantly on submit.
export default function StudentSets({ kind }: { kind: "dpp" | "quiz" }) {
  const isDpp = kind === "dpp";
  const router = useRouter();
  const [sets, setSets] = useState<TestRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [message, setMessage] = useState("Loading…");

  useEffect(() => {
    (async () => {
      const s = createClient();
      const { data: { user } } = await s.auth.getUser();
      if (!user) { router.replace("/auth"); return; }
      const rows = await loadTestsOfKind(s, kind, { onlyPublished: true });
      setSets(rows);
      const ids = rows.map((r) => r.id);
      const c: Record<string, number> = {}; const a: Attempt[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const chunk = ids.slice(i, i + 100);
        const [qs, at] = await Promise.all([
          s.from("test_questions").select("test_id").in("test_id", chunk),
          s.from("test_attempts").select("id,test_id,score,total,completed_at").eq("user_id", user.id).in("test_id", chunk).order("completed_at", { ascending: false }),
        ]);
        for (const q of qs.data || []) c[q.test_id] = (c[q.test_id] || 0) + 1;
        a.push(...((at.data || []) as Attempt[]));
      }
      setCounts(c); setAttempts(a); setMessage("");
    })().catch((e) => setMessage(errorText(e, "Could not load.")));
  }, [kind, router]);

  const byTest = useMemo(() => {
    const m = new Map<string, Attempt[]>();
    for (const a of attempts) m.set(a.test_id, [...(m.get(a.test_id) || []), a]);
    return m;
  }, [attempts]);
  const groups = useMemo(() => {
    const m = new Map<string, TestRow[]>();
    for (const t of sets) { const k = isDpp ? dayKey(t.created_at) : "all"; m.set(k, [...(m.get(k) || []), t]); }
    return [...m.entries()];
  }, [sets, isDpp]);
  const streak = dayStreak(attempts.map((a) => a.completed_at));
  const done = byTest.size;
  const avg = attempts.length ? Math.round(attempts.reduce((s, a) => s + percent(a.score, a.total), 0) / attempts.length) : null;

  const card = (t: TestRow) => {
    const list = byTest.get(t.id) || [];
    const latest = list[0];
    const best = list.reduce<Attempt | undefined>((top, a) => (!top || a.score / a.total > top.score / top.total ? a : top), undefined);
    return <article className="sf-card" key={t.id}>
      <h3>{cleanTitle(t.title)}</h3>
      {t.description && <p className="muted">{t.description}</p>}
      <p className="muted"><Clock3 size={14} style={{ verticalAlign: "-2px" }}/> {counts[t.id] || 0} question{counts[t.id] === 1 ? "" : "s"} · {t.duration_minutes} min</p>
      {latest ? <p className="sf-done"><CheckCircle2 size={15} style={{ verticalAlign: "-3px" }}/> Done · Latest {latest.score}/{latest.total} · Best {best!.score}/{best!.total}</p> : <p className="muted">Not attempted yet</p>}
      <div className="sf-row">
        <Link className="btn primary small" href={`/dashboard/tests/${t.id}`}>{latest ? "Try again" : isDpp ? "Attempt DPP" : "Play quiz"}</Link>
        {latest && <Link className="sf-link" href={`/dashboard/tests/result/${latest.id}`}>📄 Result</Link>}
      </div>
    </article>;
  };

  return <StudentFrame
    pill={isDpp ? <><ListChecks size={14}/> DAILY PRACTICE PROBLEMS</> : <><Target size={14}/> QUIZ</>}
    title={isDpp ? "Today’s practice, every day" : "Quick quizzes"}
    subtitle={isDpp ? "A fresh problem set from your teacher, day by day. Attempt it on the exam screen and see your result the moment you submit." : "Short timed quizzes from the question bank. Play, submit, and see your score instantly."}>
    {message && <p className="muted" role="status">{message}</p>}
    {!message && <div className="sf-stats">
      {isDpp && <div className="sf-stat"><span><Flame size={13}/> DPP streak</span><b>{streak} day{streak === 1 ? "" : "s"}</b></div>}
      <div className="sf-stat"><span>{isDpp ? "DPPs" : "Quizzes"} done</span><b>{done}/{sets.length}</b></div>
      <div className="sf-stat"><span>Average score</span><b>{avg === null ? "—" : `${avg}%`}</b></div>
    </div>}
    {!message && sets.length === 0 && <div className="panel empty">{isDpp ? "No DPP has been published yet. Check back soon." : "No quizzes yet. Check back soon."}</div>}
    {groups.map(([key, list]) => <div key={key}>
      {isDpp && <h2 className="sf-day">{prettyDay(key)}</h2>}
      <div className="sf-grid">{list.map(card)}</div>
    </div>)}
  </StudentFrame>;
}
