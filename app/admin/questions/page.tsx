"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import AdminShell from "@/components/AdminShell";
import { createClient } from "@/lib/supabase/client";
import { SYLLABUS } from "@/lib/syllabus";
import { BUCKET, bankDescription, deleteTestFully, errorText, loadBank, signImages, withPrefix, type BankItem } from "@/lib/sections";

type Subject = keyof typeof SYLLABUS;
const SUBJECTS = Object.keys(SYLLABUS) as Subject[];
const LETTERS = ["A", "B", "C", "D", "E", "F"];
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// Question bank questions are stored as published one-question tests marked "[BANK]",
// so they work on the existing tests tables (no extra SQL). Quizzes and DPPs copy from here.
export default function QuestionBankPage() {
  const [items, setItems] = useState<BankItem[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [subject, setSubject] = useState<Subject>(SUBJECTS[0]);
  const [chapter, setChapter] = useState(SYLLABUS[SUBJECTS[0]][0]);
  const [difficulty, setDifficulty] = useState("medium");
  const [multi, setMulti] = useState(false);
  const [question, setQuestion] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correct, setCorrect] = useState<number[]>([]);
  const [explanation, setExplanation] = useState("");
  const [filter, setFilter] = useState("All");
  const [chapterFilter, setChapterFilter] = useState("All");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Loading the question bank…");
  const [formKey, setFormKey] = useState(0);

  async function load() {
    const s = createClient();
    const list = await loadBank(s);
    setItems(list);
    setImages(await signImages(s, list.map((x) => x.image_path)));
    setMessage("");
  }
  useEffect(() => { void load().catch((e) => setMessage(errorText(e, "Could not load the question bank."))); }, []);

  function pickSubject(sub: Subject) { setSubject(sub); setChapter(SYLLABUS[sub][0]); }
  function toggleCorrect(n: number) { setCorrect((old) => multi ? (old.includes(n) ? old.filter((x) => x !== n) : [...old, n]) : [n]); }

  async function add(e: FormEvent) {
    e.preventDefault();
    const opts = options.map((o) => o.trim());
    if (!question.trim() && !image) { setMessage("Write the question or attach an image."); return; }
    if (opts.some((o) => !o)) { setMessage("Fill every option (use “A”, “B”… if the options are inside the image)."); return; }
    if (!correct.length) { setMessage("Mark the correct answer."); return; }
    if (image && (!IMAGE_TYPES.includes(image.type) || image.size > 5 * 1024 * 1024)) { setMessage("Images must be JPG, PNG, WebP or GIF under 5 MB."); return; }
    setBusy(true); setMessage("");
    const s = createClient();
    let testId: string | null = null;
    try {
      const { data: { user } } = await s.auth.getUser();
      if (!user) throw new Error("Please sign in again.");
      const answer = multi ? [...correct].sort((a, b) => a - b) : correct[0];
      const { data: test, error } = await s.from("tests").insert({
        created_by: user.id, title: withPrefix("bank", `${subject} · ${chapter}`), published: false, duration_minutes: 5,
        description: bankDescription({ s: subject, c: chapter, d: difficulty, a: answer, e: explanation.trim() }),
      }).select("id").single();
      if (error) throw error;
      testId = test.id;
      let imagePath: string | null = null;
      if (image) {
        imagePath = `${test.id}/0-${crypto.randomUUID()}.${image.name.split(".").pop()?.toLowerCase() || "img"}`;
        const { error: upError } = await s.storage.from(BUCKET).upload(imagePath, image, { contentType: image.type, upsert: false });
        if (upError) throw upError;
      }
      const { data: q, error: qError } = await s.from("test_questions").insert({ test_id: test.id, prompt: question.trim(), options: opts, question_type: multi ? "multiple_correct" : "single_correct", match_left: null, image_path: imagePath, position: 0 }).select("id").single();
      if (qError) throw qError;
      const { error: aError } = await s.from("test_answers").insert({ question_id: q.id, correct_option: multi ? null : answer, correct_answer: answer });
      if (aError) throw aError;
      const { error: pError } = await s.from("tests").update({ published: true }).eq("id", test.id);
      if (pError) throw pError;
      testId = null;
      setQuestion(""); setOptions(["", "", "", ""]); setExplanation(""); setCorrect([]); setImage(null); setFormKey((k) => k + 1);
      await load();
      setMessage("Question added. Students can see it in their Question Bank, and you can use it in quizzes and DPPs.");
    } catch (err) {
      if (testId) await deleteTestFully(s, testId).catch(() => undefined);
      setMessage(errorText(err, "Could not add the question."));
    } finally { setBusy(false); }
  }

  async function remove(item: BankItem) {
    if (!window.confirm("Delete this question from the bank? Quizzes and DPPs that already use it keep their copy.")) return;
    try { await deleteTestFully(createClient(), item.testId); setItems((old) => old.filter((x) => x.testId !== item.testId)); }
    catch (e) { setMessage(errorText(e, "Could not delete the question.")); }
  }

  const chapters = useMemo(() => filter === "All" ? [] : [...new Set(items.filter((x) => x.subject === filter).map((x) => x.chapter))], [items, filter]);
  const shown = items.filter((x) => (filter === "All" || x.subject === filter) && (chapterFilter === "All" || x.chapter === chapterFilter));
  const isRight = (x: BankItem, n: number) => Array.isArray(x.answer) ? x.answer.includes(n) : x.answer === n;

  return (
    <AdminShell title="Question bank" subtitle="Add questions by subject and chapter. Students can browse them with answers, and Quiz and DPP builders draw from them.">
      <form key={formKey} onSubmit={add} className="ad-card ad-form">
        <div><label htmlFor="sub">Subject</label><select id="sub" value={subject} onChange={(e) => pickSubject(e.target.value as Subject)}>{SUBJECTS.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label htmlFor="ch">Chapter</label><select id="ch" value={chapter} onChange={(e) => setChapter(e.target.value)}>{SYLLABUS[subject].map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label htmlFor="df">Difficulty</label><select id="df" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></div>
        <div><label htmlFor="ty">Answer type</label><select id="ty" value={multi ? "multi" : "single"} onChange={(e) => { setMulti(e.target.value === "multi"); setCorrect([]); }}><option value="single">Single correct</option><option value="multi">Multiple correct</option></select></div>
        <div className="full"><label htmlFor="qt">Question (optional when an image is attached)</label><textarea id="qt" rows={3} maxLength={2000} value={question} onChange={(e) => setQuestion(e.target.value)} /></div>
        <div className="full"><label htmlFor="img">Question image (JPG, PNG, WebP or GIF, up to 5 MB)</label><input id="img" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => setImage(e.target.files?.[0] || null)} /></div>
        {options.map((o, n) => (
          <div key={n}>
            <label htmlFor={`o${n}`}><input type={multi ? "checkbox" : "radio"} name="correct" checked={correct.includes(n)} onChange={() => toggleCorrect(n)} style={{ width: "auto", marginRight: 6 }} aria-label={`Option ${LETTERS[n]} is correct`} />Option {LETTERS[n]}{correct.includes(n) ? " · correct" : ""}</label>
            <input id={`o${n}`} maxLength={500} value={o} onChange={(e) => setOptions((old) => old.map((v, i) => (i === n ? e.target.value : v)))} />
          </div>
        ))}
        <div className="full" style={{ display: "flex", gap: 8 }}>
          {options.length < 6 && <button type="button" className="ad-ghost" onClick={() => setOptions((o) => [...o, ""])}>+ Option</button>}
          {options.length > 2 && <button type="button" className="ad-ghost" onClick={() => { setOptions((o) => o.slice(0, -1)); setCorrect((c) => c.filter((x) => x < options.length - 1)); }}>− Option</button>}
        </div>
        <div className="full"><label htmlFor="ex">Explanation (optional, shown with the answer)</label><textarea id="ex" rows={2} maxLength={1500} value={explanation} onChange={(e) => setExplanation(e.target.value)} /></div>
        <div className="full"><button className="ad-btn" disabled={busy}>{busy ? "Saving..." : "Add question"}</button></div>
        {message && <p className="ad-msg full" role="status">{message}</p>}
      </form>

      <section className="ad-card">
        <div className="ad-form" style={{ gridTemplateColumns: "1fr auto auto", alignItems: "end" }}>
          <b>{shown.length} question{shown.length === 1 ? "" : "s"}</b>
          <select aria-label="Filter by subject" value={filter} onChange={(e) => { setFilter(e.target.value); setChapterFilter("All"); }} style={{ width: "auto" }}><option>All</option>{SUBJECTS.map((x) => <option key={x}>{x}</option>)}</select>
          <select aria-label="Filter by chapter" value={chapterFilter} onChange={(e) => setChapterFilter(e.target.value)} style={{ width: "auto", maxWidth: 260 }} disabled={filter === "All"}><option>All</option>{chapters.map((x) => <option key={x}>{x}</option>)}</select>
        </div>
        {shown.length === 0 ? <p className="ad-sub" style={{ marginTop: 12 }}>No questions yet.</p> : shown.map((x) => (
          <article key={x.testId} className="ad-q">
            {x.prompt && <p style={{ whiteSpace: "pre-wrap" }}>{x.prompt}</p>}
            {x.image_path && (images[x.image_path] ? <img src={images[x.image_path]} alt="Question" style={{ maxWidth: "100%", maxHeight: 320, borderRadius: 10, background: "#fff" }} /> : <p className="ad-meta">Image attached</p>)}
            <ol type="A">{x.options.map((o, n) => <li key={n} className={isRight(x, n) ? "ok" : ""}>{o}</li>)}</ol>
            {x.explanation && <p className="ad-meta" style={{ marginTop: 8 }}>Explanation: {x.explanation}</p>}
            <p className="ad-meta" style={{ marginTop: 8 }}>{x.subject} • {x.chapter} • {x.difficulty}{Array.isArray(x.answer) ? " • multiple correct" : ""} <button className="ad-ghost" style={{ marginLeft: 8 }} onClick={() => void remove(x)}>Delete</button></p>
          </article>
        ))}
      </section>
    </AdminShell>
  );
}
