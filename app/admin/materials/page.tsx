"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import AdminShell from "@/components/AdminShell";
import { createClient } from "@/lib/supabase/client";
import {
  GENERAL_TOPIC,
  KIND_ICON,
  LEVEL_ICON,
  LEVEL_LABEL,
  MATERIAL_CLASSES,
  MATERIAL_LEVELS,
  MATERIAL_SELECT,
  MATERIAL_SUBJECTS,
  MAX_MATERIAL_SIZE,
  STUDY_MATERIALS_BUCKET,
  SUBJECT_ICON,
  classLabel,
  extensionOf,
  fileKind,
  prettySize,
  syllabusTopics,
  titleFromFileName,
  type MaterialClass,
  type MaterialLevel,
  type MaterialSubject,
  type StudyMaterial,
} from "@/lib/study-materials";

const CUSTOM = "__custom__";

type Draft = {
  title: string; description: string; chapter: string; level: MaterialLevel;
  class_level: MaterialClass; subject: MaterialSubject; published: boolean; file: File | null;
};
type Pending = { key: string; file: File; title: string; status: "waiting" | "uploading" | "done" | "error"; error?: string };

function errText(e: unknown, fallback: string) {
  return e instanceof Error ? e.message : (e as { message?: string })?.message || fallback;
}

/** Topic picker: syllabus topics + "General" + free text for anything else. */
function TopicPicker({ id, classLevel, subject, value, onChange }: { id: string; classLevel: MaterialClass; subject: MaterialSubject; value: string; onChange: (v: string) => void }) {
  const topics = useMemo(() => syllabusTopics(classLevel, subject), [classLevel, subject]);
  const known = value === "" || value === GENERAL_TOPIC || topics.includes(value);
  const [custom, setCustom] = useState(!known);
  useEffect(() => { if (!known) setCustom(true); }, [known]);
  return (
    <>
      <select id={id} required value={custom ? CUSTOM : value} onChange={(e) => {
        if (e.target.value === CUSTOM) { setCustom(true); onChange(""); } else { setCustom(false); onChange(e.target.value); }
      }}>
        <option value="" disabled>Choose a syllabus topic…</option>
        {topics.map((t, i) => <option key={t} value={t}>{i + 1}. {t}</option>)}
        <option value={GENERAL_TOPIC}>General (whole subject)</option>
        <option value={CUSTOM}>Other topic (type it)…</option>
      </select>
      {custom && <input style={{ marginTop: 8 }} required maxLength={200} placeholder="Type the topic name" value={value} onChange={(e) => onChange(e.target.value)} />}
    </>
  );
}

function LevelToggle({ value, onChange }: { value: MaterialLevel; onChange: (v: MaterialLevel) => void }) {
  return (
    <div className="sm-level" role="radiogroup" aria-label="Level">
      {MATERIAL_LEVELS.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={value === l} className={value === l ? `on ${l}` : l} onClick={() => onChange(l)}>
          {LEVEL_ICON[l]} {LEVEL_LABEL[l]}
        </button>
      ))}
    </div>
  );
}

export default function AdminMaterialsPage() {
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [classLevel, setClassLevel] = useState<MaterialClass>("11");
  const [subject, setSubject] = useState<MaterialSubject>("Physics");
  const [chapter, setChapter] = useState("");
  const [level, setLevel] = useState<MaterialLevel>("basic");
  const [description, setDescription] = useState("");
  const [published, setPublished] = useState(true);
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [message, setMessage] = useState("Loading study material...");
  const inputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [openTopic, setOpenTopic] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const { data, error } = await createClient().from("study_materials").select(MATERIAL_SELECT).order("created_at", { ascending: false });
        if (error) throw error;
        setMaterials((data ?? []) as StudyMaterial[]);
        setMessage("");
      } catch (e) {
        setMessage(errText(e, "Could not load study material.") + " Run supabase/study_materials.sql and supabase/study_materials_levels.sql in Supabase if you haven't.");
      }
    })();
  }, []);

  function addFiles(list: FileList | File[] | null) {
    if (!list) return;
    const next: Pending[] = Array.from(list).map((file) => ({
      key: crypto.randomUUID(), file, title: titleFromFileName(file.name),
      status: file.size > MAX_MATERIAL_SIZE ? "error" : "waiting",
      error: file.size > MAX_MATERIAL_SIZE ? "Larger than 500 MB" : undefined,
    }));
    setPending((cur) => [...cur, ...next]);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files);
  }

  async function uploadAll(e: FormEvent) {
    e.preventDefault();
    const topic = chapter.trim();
    if (!topic) return setMessage("Pick a syllabus topic first.");
    const queue = pending.filter((p) => (p.status === "waiting" || p.status === "error") && p.file.size <= MAX_MATERIAL_SIZE);
    if (!queue.length) return setMessage("Choose or drop at least one file first.");
    setBusy(true); setMessage("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setMessage("Please sign in again."); setBusy(false); return; }

    let ok = 0;
    for (const item of queue) {
      setPending((cur) => cur.map((p) => (p.key === item.key ? { ...p, status: "uploading", error: undefined } : p)));
      const ext = extensionOf(item.file.name);
      const path = `class-${classLevel}/${subject.toLowerCase()}/${crypto.randomUUID()}${ext ? "." + ext : ""}`;
      const type = item.file.type || "application/octet-stream";
      try {
        const { error: upErr } = await supabase.storage.from(STUDY_MATERIALS_BUCKET).upload(path, item.file, { contentType: type, upsert: false });
        if (upErr) throw upErr;
        const { data, error } = await supabase.from("study_materials").insert({
          title: (item.title.trim() || titleFromFileName(item.file.name)).slice(0, 200),
          description: description.trim(), class_level: classLevel, subject, chapter: topic.slice(0, 200), level,
          file_path: path, file_name: item.file.name.slice(0, 300), file_type: type, file_size: item.file.size,
          published, created_by: user.id,
        }).select(MATERIAL_SELECT).single();
        if (error) { await supabase.storage.from(STUDY_MATERIALS_BUCKET).remove([path]); throw error; }
        setMaterials((cur) => [data as StudyMaterial, ...cur]);
        setPending((cur) => cur.map((p) => (p.key === item.key ? { ...p, status: "done" } : p)));
        ok++;
      } catch (err) {
        setPending((cur) => cur.map((p) => (p.key === item.key ? { ...p, status: "error", error: errText(err, "Upload failed") } : p)));
      }
    }
    setPending((cur) => cur.filter((p) => p.status !== "done"));
    setOpenTopic(topic);
    setMessage(ok ? `${ok} file${ok > 1 ? "s" : ""} added to ${topic} · ${LEVEL_LABEL[level]}.` : "Nothing was uploaded. Check the errors next to each file.");
    setBusy(false);
  }

  async function togglePublished(m: StudyMaterial) {
    const { error } = await createClient().from("study_materials").update({ published: !m.published }).eq("id", m.id);
    if (error) return setMessage(error.message);
    setMaterials((cur) => cur.map((x) => (x.id === m.id ? { ...x, published: !m.published } : x)));
  }

  async function remove(m: StudyMaterial) {
    if (!confirm(`Delete "${m.title}"? Students will lose access to it.`)) return;
    const supabase = createClient();
    const { error } = await supabase.from("study_materials").delete().eq("id", m.id);
    if (error) return setMessage(error.message);
    await supabase.storage.from(STUDY_MATERIALS_BUCKET).remove([m.file_path]);
    setMaterials((cur) => cur.filter((x) => x.id !== m.id));
    setMessage("File removed.");
  }

  async function openFile(m: StudyMaterial) {
    const { data, error } = await createClient().storage.from(STUDY_MATERIALS_BUCKET).createSignedUrl(m.file_path, 600);
    if (error || !data) return setMessage(error?.message || "Could not open file.");
    window.open(data.signedUrl, "_blank", "noopener");
  }

  function startEdit(m: StudyMaterial) {
    setEditingId(m.id);
    setDraft({ title: m.title, description: m.description, chapter: m.chapter, level: m.level || "basic", class_level: m.class_level, subject: m.subject, published: m.published, file: null });
  }
  function cancelEdit() { setEditingId(null); setDraft(null); }

  async function saveEdit(m: StudyMaterial) {
    if (!draft) return;
    if (!draft.title.trim()) return setMessage("Title can't be empty.");
    if (!draft.chapter.trim()) return setMessage("Pick a topic.");
    if (draft.file && draft.file.size > MAX_MATERIAL_SIZE) return setMessage("The new file is larger than 500 MB.");
    setSaving(true); setMessage("");
    const supabase = createClient();
    let newPath: string | null = null;
    try {
      const update: Record<string, unknown> = {
        title: draft.title.trim().slice(0, 200), description: draft.description.trim().slice(0, 2000),
        chapter: draft.chapter.trim().slice(0, 200), level: draft.level,
        class_level: draft.class_level, subject: draft.subject, published: draft.published,
      };
      if (draft.file) {
        const ext = extensionOf(draft.file.name);
        const type = draft.file.type || "application/octet-stream";
        newPath = `class-${draft.class_level}/${draft.subject.toLowerCase()}/${crypto.randomUUID()}${ext ? "." + ext : ""}`;
        const { error: upErr } = await supabase.storage.from(STUDY_MATERIALS_BUCKET).upload(newPath, draft.file, { contentType: type, upsert: false });
        if (upErr) throw upErr;
        Object.assign(update, { file_path: newPath, file_name: draft.file.name.slice(0, 300), file_type: type, file_size: draft.file.size });
      }
      const { data, error } = await supabase.from("study_materials").update(update).eq("id", m.id).select(MATERIAL_SELECT).single();
      if (error) throw error;
      if (newPath) await supabase.storage.from(STUDY_MATERIALS_BUCKET).remove([m.file_path]);
      setMaterials((cur) => cur.map((x) => (x.id === m.id ? (data as StudyMaterial) : x)));
      const moved = draft.class_level !== m.class_level || draft.subject !== m.subject;
      cancelEdit();
      setMessage(moved ? `Saved and moved to Class ${draft.class_level} · ${draft.subject}.` : "Changes saved.");
    } catch (err) {
      if (newPath) await supabase.storage.from(STUDY_MATERIALS_BUCKET).remove([newPath]);
      setMessage(errText(err, "Could not save changes."));
    } finally { setSaving(false); }
  }

  const here = materials.filter((m) => m.class_level === classLevel && m.subject === subject);
  const countFor = (c: MaterialClass, s?: MaterialSubject) => materials.filter((m) => m.class_level === c && (!s || m.subject === s)).length;

  // Syllabus topics in order, then General, then any custom topics that have files.
  const topicList = useMemo(() => {
    const base = syllabusTopics(classLevel, subject);
    const extra = [...new Set(here.map((m) => m.chapter || GENERAL_TOPIC))].filter((t) => !base.includes(t) && t !== GENERAL_TOPIC);
    return [...base, GENERAL_TOPIC, ...extra];
  }, [classLevel, subject, here]);

  function renderRow(m: StudyMaterial) {
    if (editingId === m.id && draft) {
      return (
        <article className="sm-file editing" key={m.id}>
          <div className="ad-form sm-edit">
            <div className="full"><label>Title</label><input maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
            <div><label>Class</label>
              <select value={draft.class_level} onChange={(e) => setDraft({ ...draft, class_level: e.target.value as MaterialClass })}>
                {MATERIAL_CLASSES.map((c) => <option key={c} value={c}>{classLabel(c)}</option>)}
              </select>
            </div>
            <div><label>Subject</label>
              <select value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value as MaterialSubject })}>
                {MATERIAL_SUBJECTS.map((s2) => <option key={s2} value={s2}>{s2}</option>)}
              </select>
            </div>
            <div><label>Topic</label>
              <TopicPicker id={`edit-topic-${m.id}`} classLevel={draft.class_level} subject={draft.subject} value={draft.chapter} onChange={(v) => setDraft({ ...draft, chapter: v })} />
            </div>
            <div><label>Level</label><LevelToggle value={draft.level} onChange={(v) => setDraft({ ...draft, level: v })} /></div>
            <div className="full"><label>Description</label><input maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></div>
            <div className="full"><label>Replace file (optional, any type). Current: {m.file_name}</label>
              <input type="file" onChange={(e) => setDraft({ ...draft, file: e.target.files?.[0] ?? null })} />
              {draft.file && <p className="ad-meta">New file: {draft.file.name} · {prettySize(draft.file.size)}</p>}
            </div>
            <label className="full"><input type="checkbox" style={{ width: "auto" }} checked={draft.published} onChange={(e) => setDraft({ ...draft, published: e.target.checked })} /> Published for students</label>
            <div className="full sm-actions" style={{ justifyContent: "flex-start" }}>
              <button type="button" className="ad-btn" disabled={saving} onClick={() => void saveEdit(m)}>{saving ? "Saving..." : "Save changes"}</button>
              <button type="button" className="ad-ghost" disabled={saving} onClick={cancelEdit}>Cancel</button>
            </div>
          </div>
        </article>
      );
    }
    return (
      <article className="sm-file" key={m.id}>
        <span className="sm-kind">{KIND_ICON[fileKind(m.file_type, m.file_name)]}</span>
        <div className="sm-info">
          <p><strong>{m.title}</strong> {!m.published && <em className="sm-draft">Draft</em>}</p>
          <p className="ad-meta">{m.file_name} · {prettySize(m.file_size)} · {new Date(m.created_at).toLocaleDateString()}</p>
          {m.description && <p className="ad-meta">{m.description}</p>}
        </div>
        <div className="sm-actions">
          <button type="button" className="ad-ghost" onClick={() => void openFile(m)}>Open</button>
          <button type="button" className="ad-ghost" onClick={() => startEdit(m)}>Edit</button>
          <button type="button" className="ad-ghost" onClick={() => void togglePublished(m)}>{m.published ? "Unpublish" : "Publish"}</button>
          <button type="button" className="ad-ghost" onClick={() => void remove(m)}>Delete</button>
        </div>
      </article>
    );
  }

  return (
    <AdminShell title="Study material" subtitle="Upload any file type (JPG, JPEG, PNG, PDF, Word, PowerPoint, Excel, video, audio, ZIP) under a syllabus topic, as Basic or Brain Teasers.">
      <style>{css}</style>

      <div className="sm-tabs" role="tablist" aria-label="Class">
        {MATERIAL_CLASSES.map((c) => (
          <button key={c} type="button" role="tab" aria-selected={c === classLevel} className={`sm-tab ${c === classLevel ? "on" : ""}`} onClick={() => { setClassLevel(c); setChapter(""); setOpenTopic(null); }}>
            <b>Class {c}</b><small>{countFor(c)} files</small>
          </button>
        ))}
      </div>
      <div className="sm-tabs sub" role="tablist" aria-label="Subject">
        {MATERIAL_SUBJECTS.map((s) => (
          <button key={s} type="button" role="tab" aria-selected={s === subject} className={`sm-tab ${s === subject ? "on" : ""}`} onClick={() => { setSubject(s); setChapter(""); setOpenTopic(null); }}>
            {SUBJECT_ICON[s]} {s} <small>({countFor(classLevel, s)})</small>
          </button>
        ))}
      </div>

      <form className="ad-card ad-form" onSubmit={uploadAll}>
        <p className="full sm-where">Uploading to <b>{classLabel(classLevel)}</b> → <b>{subject}</b>{chapter && <> → <b>{chapter}</b></>} → <b>{LEVEL_LABEL[level]}</b></p>
        <div>
          <label htmlFor="sm-topic">Syllabus topic</label>
          <TopicPicker id="sm-topic" classLevel={classLevel} subject={subject} value={chapter} onChange={setChapter} />
        </div>
        <div>
          <label>Section</label>
          <LevelToggle value={level} onChange={setLevel} />
        </div>
        <div className="full">
          <label htmlFor="sm-desc">Short description (optional, applies to every file in this upload)</label>
          <input id="sm-desc" maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <div className={`full sm-drop ${dragOver ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDrop}
          onClick={() => inputRef.current?.click()} role="button" tabIndex={0}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") inputRef.current?.click(); }}>
          <span className="sm-drop-icon">📤</span>
          <b>Drop files here or click to choose</b>
          <small>Any file type · many files at once · up to 500 MB each</small>
          <input ref={inputRef} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        </div>

        {pending.length > 0 && (
          <ul className="full sm-pending">
            {pending.map((p) => (
              <li key={p.key} className={p.status}>
                <span>{KIND_ICON[fileKind(p.file.type, p.file.name)]}</span>
                <input aria-label={`Title for ${p.file.name}`} value={p.title} maxLength={200} disabled={p.status === "uploading"} onChange={(e) => setPending((cur) => cur.map((x) => (x.key === p.key ? { ...x, title: e.target.value } : x)))} />
                <small>{p.file.name} · {prettySize(p.file.size)}</small>
                <em>{p.status === "uploading" ? "Uploading…" : p.status === "error" ? p.error : "Ready"}</em>
                {p.status !== "uploading" && <button type="button" className="ad-ghost" onClick={() => setPending((cur) => cur.filter((x) => x.key !== p.key))}>✕</button>}
              </li>
            ))}
          </ul>
        )}

        <label className="full"><input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} style={{ width: "auto" }} /> Publish for students right away</label>
        <div className="full">
          <button className="ad-btn" disabled={busy || pending.length === 0 || !chapter.trim()}>
            {busy ? "Uploading..." : `Upload ${pending.length || ""} file${pending.length === 1 ? "" : "s"}`}
          </button>
        </div>
        {message && <p className="ad-msg full" role="status">{message}</p>}
      </form>

      <section className="ad-card">
        <h2 style={{ marginTop: 0 }}>Class {classLevel} · {subject} topics <span className="ad-meta">({here.length} files)</span></h2>
        <div className="sm-topics">
          {topicList.map((topic, i) => {
            const items = here.filter((m) => (m.chapter || GENERAL_TOPIC) === topic);
            const isOpen = openTopic === topic;
            return (
              <div key={topic} className={`sm-topic ${isOpen ? "open" : ""} ${items.length ? "" : "empty"}`}>
                <button type="button" className="sm-topic-head" aria-expanded={isOpen} onClick={() => setOpenTopic(isOpen ? null : topic)}>
                  <span className="sm-num">{topic === GENERAL_TOPIC ? "★" : i + 1}</span>
                  <span className="sm-topic-name">{topic}</span>
                  {MATERIAL_LEVELS.map((l) => <span key={l} className={`sm-chip ${l}`}>{LEVEL_ICON[l]} {items.filter((m) => (m.level || "basic") === l).length}</span>)}
                  <span className="sm-caret">▾</span>
                </button>
                {isOpen && (
                  <div className="sm-topic-body">
                    {MATERIAL_LEVELS.map((l) => {
                      const list = items.filter((m) => (m.level || "basic") === l);
                      return (
                        <div key={l} className="sm-level-block">
                          <h3>{LEVEL_ICON[l]} {LEVEL_LABEL[l]} <small>({list.length})</small>
                            <button type="button" className="ad-ghost" onClick={() => { setChapter(topic); setLevel(l); window.scrollTo({ top: 0, behavior: "smooth" }); }}>+ Add here</button>
                          </h3>
                          {list.length === 0 ? <p className="ad-meta">Nothing yet.</p> : list.map(renderRow)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </AdminShell>
  );
}

const css = `
.sm-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.sm-tab{display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(18,28,37,.85);color:#e8f1f5;font:inherit;cursor:pointer}
.sm-tabs.sub .sm-tab{flex-direction:row;justify-content:center;gap:6px;padding:10px}
.sm-tab small{color:rgba(232,241,245,.55);font-size:12px}
.sm-tab.on{border-color:#22d3ee;background:rgba(34,211,238,.14)}
.sm-where{margin:0;color:rgba(232,241,245,.75)}
.sm-level{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sm-level button{padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:#0c141b;color:#e8f1f5;font:inherit;cursor:pointer}
.sm-level button.on.basic{border-color:#4ade80;background:rgba(74,222,128,.14)}
.sm-level button.on.brain_teaser{border-color:#c084fc;background:rgba(192,132,252,.16)}
.sm-drop{display:flex;flex-direction:column;align-items:center;gap:6px;padding:28px 16px;border:2px dashed rgba(34,211,238,.4);border-radius:16px;text-align:center;cursor:pointer;transition:.2s}
.sm-drop.over,.sm-drop:hover{background:rgba(34,211,238,.08);border-color:#22d3ee}
.sm-drop small{color:rgba(232,241,245,.6)}
.sm-drop-icon{font-size:30px}
.sm-pending{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.sm-pending li{display:grid;grid-template-columns:28px 1fr auto auto;grid-template-areas:"i t e x" "i n n n";gap:4px 10px;align-items:center;padding:10px 12px;border-radius:12px;background:#0c141b;border:1px solid rgba(255,255,255,.08)}
.sm-pending li>span{grid-area:i;font-size:20px}
.sm-pending li>input{grid-area:t;padding:6px 10px!important}
.sm-pending li>small{grid-area:n;color:rgba(232,241,245,.5);font-size:12px;word-break:break-all}
.sm-pending li>em{grid-area:e;font-style:normal;font-size:12px;color:#7fe7f2}
.sm-pending li>button{grid-area:x}
.sm-pending li.error{border-color:rgba(255,107,107,.5)}
.sm-pending li.error>em{color:#ff8a8a}
.sm-topics{display:flex;flex-direction:column;gap:8px}
.sm-topic{border:1px solid rgba(255,255,255,.08);border-radius:14px;background:#0c141b;overflow:hidden}
.sm-topic.open{border-color:rgba(34,211,238,.45)}
.sm-topic.empty .sm-topic-name{color:rgba(232,241,245,.55)}
.sm-topic-head{width:100%;display:flex;align-items:center;gap:10px;padding:12px 14px;background:none;border:0;color:#e8f1f5;font:inherit;text-align:left;cursor:pointer}
.sm-num{width:28px;height:28px;flex:none;display:grid;place-items:center;border-radius:50%;background:rgba(34,211,238,.12);color:#7fe7f2;font-size:12px;font-weight:700}
.sm-topic-name{flex:1;font-weight:600}
.sm-chip{font-size:12px;padding:2px 8px;border-radius:99px;background:rgba(255,255,255,.06)}
.sm-chip.basic{color:#86efac}.sm-chip.brain_teaser{color:#d8b4fe}
.sm-caret{transition:transform .2s;color:rgba(232,241,245,.5)}
.sm-topic.open .sm-caret{transform:rotate(180deg)}
.sm-topic-body{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:0 14px 14px}
.sm-level-block h3{display:flex;align-items:center;gap:8px;margin:6px 0;font-size:15px}
.sm-level-block h3 small{color:rgba(232,241,245,.5);font-weight:400}
.sm-level-block h3 button{margin-left:auto}
.sm-file{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid rgba(255,255,255,.07)}
.sm-file.editing{display:block}
.sm-file p{margin:0 0 4px}
.sm-kind{font-size:22px;line-height:1}
.sm-info{flex:1;min-width:0;word-break:break-word}
.sm-draft{font-style:normal;font-size:11px;padding:1px 7px;border-radius:99px;background:rgba(255,200,80,.15);color:#fcd34d}
.sm-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.sm-edit{padding:4px 0}
@media(max-width:860px){.sm-topic-body{grid-template-columns:1fr}.sm-file{flex-wrap:wrap}}
@media(max-width:760px){.sm-tabs{grid-template-columns:repeat(2,1fr)}}
`;
