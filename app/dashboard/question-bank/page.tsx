"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Library } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import StudentFrame from "@/components/StudentFrame";
import { errorText, loadBank, signImages, type BankItem } from "@/lib/sections";

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const PAGE = 20;

export default function StudentQuestionBank() {
  const router = useRouter();
  const [items, setItems] = useState<BankItem[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [subject, setSubject] = useState("All");
  const [chapter, setChapter] = useState("All");
  const [difficulty, setDifficulty] = useState("All");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [limit, setLimit] = useState(PAGE);
  const asked = useRef(new Set<string>());
  const [message, setMessage] = useState("Loading the question bank…");

  useEffect(() => {
    (async () => {
      const s = createClient();
      const { data: { user } } = await s.auth.getUser();
      if (!user) { router.replace("/auth"); return; }
      setItems(await loadBank(s));
      setMessage("");
    })().catch((e) => setMessage(errorText(e, "Could not load the question bank.")));
  }, [router]);

  const subjects = useMemo(() => [...new Set(items.map((x) => x.subject))].sort(), [items]);
  const chapters = useMemo(() => [...new Set(items.filter((x) => subject === "All" || x.subject === subject).map((x) => x.chapter))].sort(), [items, subject]);
  const shown = useMemo(() => items.filter((x) => (subject === "All" || x.subject === subject) && (chapter === "All" || x.chapter === chapter) && (difficulty === "All" || x.difficulty === difficulty)), [items, subject, chapter, difficulty]);
  const visible = shown.slice(0, limit);

  // Sign images only for the questions on screen.
  useEffect(() => {
    const need = visible.map((x) => x.image_path).filter((p): p is string => !!p && !asked.current.has(p));
    if (!need.length) return;
    need.forEach((p) => asked.current.add(p));
    void signImages(createClient(), need).then((m) => setImages((old) => ({ ...old, ...m })));
  }, [visible]);

  const isRight = (x: BankItem, n: number) => Array.isArray(x.answer) ? x.answer.includes(n) : x.answer === n;

  return <StudentFrame pill={<><Library size={14}/> QUESTION BANK</>} title="Practise chapter by chapter" subtitle="Browse questions by subject and chapter. Try each one yourself, then tap Show answer.">
    {message && <p className="muted" role="status">{message}</p>}
    {!message && items.length === 0 && <div className="panel empty">The question bank is empty for now. Your teacher is adding questions — check back soon.</div>}
    {items.length > 0 && <>
      <div className="sf-tabs" style={{ marginTop: 16 }}>{["All", ...subjects].map((x) => <button key={x} type="button" className={`sf-tab ${subject === x ? "on" : ""}`} onClick={() => { setSubject(x); setChapter("All"); setLimit(PAGE); }}>{x}</button>)}</div>
      <div className="sf-row" style={{ marginTop: 12 }}>
        <select className="sf-select" aria-label="Chapter" value={chapter} onChange={(e) => { setChapter(e.target.value); setLimit(PAGE); }}><option value="All">All chapters</option>{chapters.map((x) => <option key={x}>{x}</option>)}</select>
        <select className="sf-select" aria-label="Difficulty" value={difficulty} onChange={(e) => { setDifficulty(e.target.value); setLimit(PAGE); }}><option value="All">Any difficulty</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>
        <span className="muted">{shown.length} question{shown.length === 1 ? "" : "s"}</span>
      </div>
      <div style={{ display: "grid", gap: 14, marginTop: 16 }}>
        {visible.map((x, i) => <article className="sf-card" key={x.questionId}>
          <p className="muted" style={{ fontSize: 13 }}>Q{i + 1} · {x.subject} · {x.chapter} · {x.difficulty}{Array.isArray(x.answer) ? " · one or more correct" : ""}</p>
          {x.prompt && <p style={{ whiteSpace: "pre-wrap", fontSize: 16 }}>{x.prompt}</p>}
          {x.image_path && (images[x.image_path] ? <img className="sf-img" src={images[x.image_path]} alt={`Question ${i + 1}`} /> : <p className="muted">Loading image…</p>)}
          <div>{x.options.map((o, n) => <div key={n} className={`sf-opt ${open[x.questionId] && isRight(x, n) ? "ok" : ""}`}><b>{LETTERS[n]}.</b> {o}{open[x.questionId] && isRight(x, n) ? " ✓" : ""}</div>)}</div>
          {open[x.questionId] && x.explanation && <p className="muted" style={{ whiteSpace: "pre-wrap" }}><b>Explanation:</b> {x.explanation}</p>}
          <div><button type="button" className="btn small" onClick={() => setOpen((o) => ({ ...o, [x.questionId]: !o[x.questionId] }))}>{open[x.questionId] ? "Hide answer" : "Show answer"}</button></div>
        </article>)}
      </div>
      {shown.length > limit && <div style={{ textAlign: "center", marginTop: 18 }}><button type="button" className="btn" onClick={() => setLimit((l) => l + PAGE)}>Show more</button></div>}
    </>}
  </StudentFrame>;
}
