"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { createSetFromBank, deleteTestFully, errorText, loadBank, loadTestsOfKind, cleanTitle, dayKey, prettyDay, type BankItem, type TestRow } from "@/lib/sections";

// Admin builder for DPPs and quizzes: pick questions from the question bank
// (by subject / chapter / difficulty, random N or hand-picked) and publish them as a test.
export default function BankSetBuilder({ kind }: { kind: "dpp" | "quiz" }) {
  const isDpp = kind === "dpp";
  const [bank, setBank] = useState<BankItem[]>([]);
  const [sets, setSets] = useState<TestRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [subject, setSubject] = useState("All");
  const [chapter, setChapter] = useState("All");
  const [difficulty, setDifficulty] = useState("All");
  const [count, setCount] = useState(isDpp ? 10 : 5);
  const [picked, setPicked] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState(isDpp ? 30 : 10);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Loading…");

  async function loadSets() {
    const s = createClient();
    const rows = await loadTestsOfKind(s, kind);
    setSets(rows);
    const ids = rows.map((r) => r.id); const c: Record<string, number> = {};
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await s.from("test_questions").select("test_id").in("test_id", ids.slice(i, i + 100));
      for (const q of data || []) c[q.test_id] = (c[q.test_id] || 0) + 1;
    }
    setCounts(c);
  }
  useEffect(() => {
    (async () => {
      const s = createClient();
      setBank(await loadBank(s));
      await loadSets();
      setMessage("");
    })().catch((e) => setMessage(errorText(e, "Could not load.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const subjects = useMemo(() => [...new Set(bank.map((b) => b.subject))].sort(), [bank]);
  const chapters = useMemo(() => [...new Set(bank.filter((b) => subject === "All" || b.subject === subject).map((b) => b.chapter))].sort(), [bank, subject]);
  const pool = useMemo(() => bank.filter((b) => (subject === "All" || b.subject === subject) && (chapter === "All" || b.chapter === chapter) && (difficulty === "All" || b.difficulty === difficulty)), [bank, subject, chapter, difficulty]);
  const pickedItems = picked.map((id) => bank.find((b) => b.questionId === id)).filter((b): b is BankItem => !!b);

  function randomPick() {
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, Math.max(1, count));
    setPicked(shuffled.map((b) => b.questionId));
    if (!title.trim()) setTitle(isDpp ? `DPP ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })} · ${chapter !== "All" ? chapter : subject !== "All" ? subject : "Mixed"}` : `${chapter !== "All" ? chapter : subject !== "All" ? subject : "Mixed"} quiz`);
  }
  function toggle(id: string) { setPicked((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]); }

  async function publish(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) { setMessage("Give it a title."); return; }
    if (!pickedItems.length) { setMessage("Pick at least one question."); return; }
    setBusy(true); setMessage("");
    try {
      await createSetFromBank(createClient(), { kind, title, description, durationMinutes: duration, items: pickedItems });
      setPicked([]); setTitle(""); setDescription("");
      await loadSets();
      setMessage(`${isDpp ? "DPP" : "Quiz"} published. Students can open it now.`);
    } catch (err) { setMessage(errorText(err, "Could not publish.")); } finally { setBusy(false); }
  }

  async function remove(t: TestRow) {
    if (!window.confirm(`Delete “${cleanTitle(t.title)}”? Student attempts on it are removed too.`)) return;
    try { await deleteTestFully(createClient(), t.id); setSets((old) => old.filter((x) => x.id !== t.id)); }
    catch (e) { setMessage(errorText(e, "Could not delete.")); }
  }

  const label = isDpp ? "DPP" : "quiz";
  return <>
    <div className="ad-card" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
      <div><b>Write questions directly</b><p className="ad-sub" style={{ fontSize: 14 }}>Text or image questions, single / multiple correct, match the columns.</p></div>
      <Link className="ad-btn" href={`/admin/tests?kind=${kind}`}>Write a new {label} →</Link>
    </div>

    <form className="ad-card ad-form" onSubmit={publish}>
      <div className="full"><b>Build from the question bank</b> <span className="ad-meta">· {bank.length} question{bank.length === 1 ? "" : "s"} in the bank{bank.length === 0 ? " — add some in Question Bank first" : ""}</span></div>
      <div><label htmlFor="bs-sub">Subject</label><select id="bs-sub" value={subject} onChange={(e) => { setSubject(e.target.value); setChapter("All"); }}><option>All</option>{subjects.map((x) => <option key={x}>{x}</option>)}</select></div>
      <div><label htmlFor="bs-ch">Chapter</label><select id="bs-ch" value={chapter} onChange={(e) => setChapter(e.target.value)}><option>All</option>{chapters.map((x) => <option key={x}>{x}</option>)}</select></div>
      <div><label htmlFor="bs-df">Difficulty</label><select id="bs-df" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option>All</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></div>
      <div><label htmlFor="bs-n">Random questions ({pool.length} match)</label><div style={{ display: "flex", gap: 8 }}><input id="bs-n" type="number" min={1} max={100} value={count} onChange={(e) => setCount(Math.min(100, Math.max(1, Number(e.target.value) || 1)))} /><button type="button" className="ad-ghost" onClick={randomPick} disabled={!pool.length}>Pick random</button></div></div>
      <div className="full" style={{ maxHeight: 300, overflowY: "auto", border: "1px solid rgba(255,255,255,.08)", borderRadius: 12, padding: "4px 12px" }}>
        {pool.length === 0 ? <p className="ad-sub" style={{ padding: 8 }}>No bank questions match.</p> : pool.map((b) => <label key={b.questionId} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,.05)", fontSize: 14, color: "inherit" }}>
          <input type="checkbox" checked={picked.includes(b.questionId)} onChange={() => toggle(b.questionId)} style={{ width: "auto", marginTop: 3 }} />
          <span>{b.prompt ? b.prompt.slice(0, 140) : "🖼 Image question"} <span className="ad-meta">· {b.chapter} · {b.difficulty}</span></span>
        </label>)}
      </div>
      <div><label htmlFor="bs-t">Title</label><input id="bs-t" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isDpp ? "e.g. DPP 3 · Laws of Motion" : "e.g. Kinematics quick quiz"} /></div>
      <div><label htmlFor="bs-d">Timer (minutes)</label><input id="bs-d" type="number" min={1} max={300} value={duration} onChange={(e) => setDuration(Math.min(300, Math.max(1, Number(e.target.value) || 1)))} /></div>
      <div className="full"><label htmlFor="bs-desc">Note for students (optional)</label><input id="bs-desc" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div className="full"><button className="ad-btn" disabled={busy || !pickedItems.length}>{busy ? "Publishing…" : `Publish ${label} with ${pickedItems.length} question${pickedItems.length === 1 ? "" : "s"}`}</button></div>
      {message && <p className="ad-msg full" role="status">{message}</p>}
    </form>

    <section className="ad-card">
      <b>Published {isDpp ? "DPPs" : "quizzes"} ({sets.length})</b>
      {sets.length === 0 ? <p className="ad-sub" style={{ marginTop: 10 }}>None yet.</p> : sets.map((t) => <article key={t.id} className="ad-q">
        <p><b>{cleanTitle(t.title)}</b> {!t.published && <span className="ad-meta">(draft)</span>}</p>
        <p className="ad-meta">{prettyDay(dayKey(t.created_at))} · {counts[t.id] || 0} question{counts[t.id] === 1 ? "" : "s"} · {t.duration_minutes} min{t.description ? ` · ${t.description}` : ""} <button className="ad-ghost" style={{ marginLeft: 8 }} onClick={() => void remove(t)}>Delete</button></p>
      </article>)}
    </section>
  </>;
}
