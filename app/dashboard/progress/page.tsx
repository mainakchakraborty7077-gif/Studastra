"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { TrendingUp } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import StudentFrame from "@/components/StudentFrame";
import { KIND_LABEL, cleanTitle, dayKey, dayStreak, errorText, kindOf, percent, prettyDay, type SectionKind } from "@/lib/sections";

type Attempt = { id: string; test_id: string; score: number; total: number; completed_at: string; attempted?: number | null; time_taken_seconds?: number | null };
type Item = { id: string; title: string; kind: string; created_at: string };

export default function ProgressPage() {
  const router = useRouter();
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [items, setItems] = useState<Item[]>([]);
  const [message, setMessage] = useState("Loading your progress…");

  useEffect(() => {
    (async () => {
      const s = createClient();
      const { data: { user } } = await s.auth.getUser();
      if (!user) { router.replace("/auth"); return; }
      let rows: Attempt[];
      const full = await s.from("test_attempts").select("id,test_id,score,total,completed_at,attempted,time_taken_seconds").eq("user_id", user.id).order("completed_at", { ascending: true });
      if (full.error) {
        const basic = await s.from("test_attempts").select("id,test_id,score,total,completed_at").eq("user_id", user.id).order("completed_at", { ascending: true });
        if (basic.error) throw basic.error;
        rows = (basic.data || []) as Attempt[];
      } else rows = (full.data || []) as Attempt[];
      const ids = [...new Set(rows.map((r) => r.test_id))]; const t: Record<string, string> = {};
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await s.from("tests").select("id,title").in("id", ids.slice(i, i + 100));
        for (const x of data || []) t[x.id] = x.title;
      }
      const study = await s.from("study_items").select("id,title,kind,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(500);
      setAttempts(rows); setTitles(t); setItems((study.data || []) as Item[]); setMessage("");
    })().catch((e) => setMessage(errorText(e, "Could not load your progress.")));
  }, [router]);

  const kindOfTest = (id: string): SectionKind => titles[id] ? kindOf(titles[id]) : "test";
  const stats = useMemo(() => {
    const pcts = attempts.map((a) => percent(a.score, a.total));
    const dpp = attempts.filter((a) => kindOfTest(a.test_id) === "dpp");
    const answered = attempts.filter((a) => typeof a.attempted === "number");
    const answeredSum = answered.reduce((s, a) => s + (a.attempted || 0), 0);
    return {
      attempts: attempts.length,
      avg: pcts.length ? Math.round(pcts.reduce((s, p) => s + p, 0) / pcts.length) : null,
      best: pcts.length ? Math.max(...pcts) : null,
      accuracy: answeredSum ? Math.round((answered.reduce((s, a) => s + a.score, 0) / answeredSum) * 100) : null,
      dppStreak: dayStreak(dpp.map((a) => a.completed_at)),
      dppDone: new Set(dpp.map((a) => a.test_id)).size,
      quizDone: new Set(attempts.filter((a) => kindOfTest(a.test_id) === "quiz").map((a) => a.test_id)).size,
      activeDays: new Set([...attempts.map((a) => a.completed_at), ...items.map((i) => i.created_at)].map(dayKey)).size,
      studyStreak: dayStreak([...attempts.map((a) => a.completed_at), ...items.map((i) => i.created_at)]),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempts, items, titles]);

  const perTest = useMemo(() => {
    const m = new Map<string, Attempt[]>();
    for (const a of attempts) m.set(a.test_id, [...(m.get(a.test_id) || []), a]);
    return [...m.entries()].map(([id, list]) => ({ id, list, latest: list[list.length - 1], best: Math.max(...list.map((a) => percent(a.score, a.total))) }))
      .sort((a, b) => b.latest.completed_at.localeCompare(a.latest.completed_at));
  }, [attempts]);

  const recent = attempts.slice(-24);
  const W = 640, H = 170, pad = 24;
  const pts = recent.map((a, i) => [pad + (recent.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (recent.length - 1)), H - pad - (percent(a.score, a.total) / 100) * (H - 2 * pad)] as const);
  const goals = items.filter((i) => i.kind === "goal").length;
  const notes = items.filter((i) => i.kind === "note").length;

  return <StudentFrame pill={<><TrendingUp size={14}/> PROGRESS</>} title="Your progress" subtitle="Your scores over time, every test, quiz and DPP, and your study streak — all in one place.">
    {message && <p className="muted" role="status">{message}</p>}
    {!message && <>
      <div className="sf-stats">
        <div className="sf-stat"><span>Attempts</span><b>{stats.attempts}</b></div>
        <div className="sf-stat"><span>Average score</span><b>{stats.avg === null ? "—" : `${stats.avg}%`}</b></div>
        <div className="sf-stat"><span>Best score</span><b>{stats.best === null ? "—" : `${stats.best}%`}</b></div>
        <div className="sf-stat"><span>Accuracy</span><b>{stats.accuracy === null ? "—" : `${stats.accuracy}%`}</b><span>correct of answered</span></div>
        <div className="sf-stat"><span>🔥 DPP streak</span><b>{stats.dppStreak} day{stats.dppStreak === 1 ? "" : "s"}</b><span>{stats.dppDone} DPP{stats.dppDone === 1 ? "" : "s"} done</span></div>
        <div className="sf-stat"><span>Quizzes done</span><b>{stats.quizDone}</b></div>
        <div className="sf-stat"><span>Study streak</span><b>{stats.studyStreak} day{stats.studyStreak === 1 ? "" : "s"}</b><span>{stats.activeDays} active day{stats.activeDays === 1 ? "" : "s"}</span></div>
        <div className="sf-stat"><span>Goals · Notes</span><b>{goals} · {notes}</b></div>
      </div>

      <h2 style={{ fontSize: 22, margin: "26px 0 10px" }}>Scores over time</h2>
      {recent.length === 0 ? <div className="panel empty">No attempts yet. Try a <Link className="sf-link" href="/dashboard/dpp">DPP</Link>, a <Link className="sf-link" href="/dashboard/quiz">quiz</Link> or a <Link className="sf-link" href="/dashboard/tests">practice test</Link>.</div> :
        <div className="sf-card"><svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Score percentage for your recent attempts">
          {[0, 50, 100].map((v) => { const y = H - pad - (v / 100) * (H - 2 * pad); return <g key={v}><line x1={pad} x2={W - pad} y1={y} y2={y} stroke="#ffffff1a" /><text x={2} y={y + 4} fill="#a5a9c7" fontSize="10">{v}%</text></g>; })}
          {pts.length > 1 && <polyline fill="none" stroke="#9c83ff" strokeWidth="2.5" points={pts.map((p) => p.join(",")).join(" ")} />}
          {pts.map((p, i) => <circle key={recent[i].id} cx={p[0]} cy={p[1]} r="4" fill="#f2c46d"><title>{`${cleanTitle(titles[recent[i].test_id])}: ${recent[i].score}/${recent[i].total} · ${prettyDay(dayKey(recent[i].completed_at))}`}</title></circle>)}
        </svg><p className="muted" style={{ fontSize: 13 }}>Your last {recent.length} attempt{recent.length === 1 ? "" : "s"}, oldest on the left.</p></div>}

      {perTest.length > 0 && <>
        <h2 style={{ fontSize: 22, margin: "26px 0 10px" }}>Every test</h2>
        <div className="sf-table-wrap"><table className="sf-table">
          <thead><tr><th>Test</th><th>Type</th><th>Attempts</th><th>Latest</th><th>Best</th><th>Last tried</th></tr></thead>
          <tbody>{perTest.map((t) => <tr key={t.id}>
            <td>{titles[t.id] ? cleanTitle(titles[t.id]) : "Removed test"}</td>
            <td>{KIND_LABEL[kindOfTest(t.id)]}</td>
            <td>{t.list.length}</td>
            <td><Link className="sf-link" href={`/dashboard/tests/result/${t.latest.id}`}>{t.latest.score}/{t.latest.total}</Link></td>
            <td>{t.best}%</td>
            <td>{prettyDay(dayKey(t.latest.completed_at))}</td>
          </tr>)}</tbody>
        </table></div>
      </>}

      {items.length > 0 && <>
        <h2 style={{ fontSize: 22, margin: "26px 0 10px" }}>Recent goals &amp; notes</h2>
        <div className="sf-grid">{items.slice(0, 6).map((i) => <article className="sf-card" key={i.id}><p className="muted" style={{ fontSize: 13 }}>{i.kind === "goal" ? "🎯 Goal" : "🗒️ Note"} · {prettyDay(dayKey(i.created_at))}</p><h3 style={{ fontSize: 16 }}>{i.title}</h3></article>)}</div>
      </>}
    </>}
  </StudentFrame>;
}
