"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import StudentFrame from "@/components/StudentFrame";
import { createClient } from "@/lib/supabase/client";
import { batchById, readSavedBatch } from "@/lib/batches";
import {
  GENERAL_TOPIC,
  KIND_ICON,
  LEVEL_HINT,
  LEVEL_ICON,
  LEVEL_LABEL,
  MATERIAL_CLASSES,
  MATERIAL_LEVELS,
  MATERIAL_SELECT,
  MATERIAL_SUBJECTS,
  STUDY_MATERIALS_BUCKET,
  SUBJECT_ICON,
  classLabel,
  fileKind,
  prettySize,
  syllabusTopics,
  type MaterialClass,
  type MaterialLevel,
  type MaterialSubject,
  type StudyMaterial,
} from "@/lib/study-materials";

type Links = { view: string; download: string };
const levelOf = (m: StudyMaterial): MaterialLevel => m.level || "basic";

export default function StudyMaterialPage() {
  const router = useRouter();
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [classLevel, setClassLevel] = useState<MaterialClass>("11");
  const [subject, setSubject] = useState<MaterialSubject>("Physics");
  const [search, setSearch] = useState("");
  const [openTopic, setOpenTopic] = useState<string | null>(null);
  const [level, setLevel] = useState<MaterialLevel>("basic");
  const [links, setLinks] = useState<Record<string, Links>>({});
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const saved = batchById(readSavedBatch()?.batch);
    if (saved) setClassLevel(saved.classLevel as MaterialClass);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = createClient();
        const { data: { user } } = await s.auth.getUser();
        if (!user) { router.replace("/auth"); return; }
        const { data, error } = await s.from("study_materials").select(MATERIAL_SELECT).eq("published", true).order("created_at", { ascending: true });
        if (error) throw error;
        if (!cancelled) setMaterials((data ?? []) as StudyMaterial[]);
      } catch (e) {
        if (!cancelled) setMessage(e instanceof Error ? e.message : "Could not load study material.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [router]);

  const here = useMemo(() => materials.filter((m) => m.class_level === classLevel && m.subject === subject), [materials, classLevel, subject]);

  const topics = useMemo(() => {
    const base = syllabusTopics(classLevel, subject);
    const extra = [...new Set(here.map((m) => m.chapter || GENERAL_TOPIC))].filter((t) => !base.includes(t) && t !== GENERAL_TOPIC);
    const hasGeneral = here.some((m) => (m.chapter || GENERAL_TOPIC) === GENERAL_TOPIC);
    const all = [...base, ...extra, ...(hasGeneral ? [GENERAL_TOPIC] : [])];
    const q = search.trim().toLowerCase();
    return all
      .map((name, i) => {
        const items = here.filter((m) => (m.chapter || GENERAL_TOPIC) === name);
        const matches = !q || name.toLowerCase().includes(q) || items.some((m) => `${m.title} ${m.description} ${m.file_name}`.toLowerCase().includes(q));
        return { name, index: i + 1, items, matches };
      })
      .filter((t) => t.matches);
  }, [classLevel, subject, here, search]);

  const covered = topics.filter((t) => t.items.length > 0).length;
  const current = topics.find((t) => t.name === openTopic);
  const visible = useMemo(() => (current ? current.items.filter((m) => levelOf(m) === level) : []), [current, level]);

  function toggleTopic(name: string, items: StudyMaterial[]) {
    if (openTopic === name) { setOpenTopic(null); return; }
    setOpenTopic(name);
    setLevel(items.some((m) => levelOf(m) === "basic") || !items.length ? "basic" : "brain_teaser");
  }

  // Signed links for the open topic's files (valid 1 hour).
  useEffect(() => {
    const need = (current?.items ?? []).filter((m) => !links[m.id]);
    if (!need.length) return;
    void (async () => {
      const s = createClient();
      const out: Record<string, Links> = {};
      await Promise.all(need.map(async (m) => {
        const [v, d] = await Promise.all([
          s.storage.from(STUDY_MATERIALS_BUCKET).createSignedUrl(m.file_path, 3600),
          s.storage.from(STUDY_MATERIALS_BUCKET).createSignedUrl(m.file_path, 3600, { download: m.file_name }),
        ]);
        if (v.data?.signedUrl) out[m.id] = { view: v.data.signedUrl, download: d.data?.signedUrl ?? v.data.signedUrl };
      }));
      setLinks((cur) => ({ ...cur, ...out }));
    })();
  }, [current, links]);

  const count = (c: MaterialClass, s?: MaterialSubject) => materials.filter((m) => m.class_level === c && (!s || m.subject === s)).length;

  return (
    <StudentFrame pill="STUDY MATERIAL" title="Study material" subtitle="Choose your class and subject, then tap a syllabus topic to open its Basic and Brain Teaser material.">
      <style>{css}</style>
      <div className="mt-tabs" role="tablist" aria-label="Class">
        {MATERIAL_CLASSES.map((c) => (
          <button key={c} type="button" role="tab" aria-selected={c === classLevel} className={`mt-tab ${c === classLevel ? "on" : ""}`} onClick={() => { setClassLevel(c); setOpenTopic(null); }}>
            <b>Class {c}</b><small>{classLabel(c).split(" · ")[1]} · {count(c)}</small>
          </button>
        ))}
      </div>
      <div className="mt-tabs sub" role="tablist" aria-label="Subject">
        {MATERIAL_SUBJECTS.map((s) => (
          <button key={s} type="button" role="tab" aria-selected={s === subject} className={`mt-tab ${s === subject ? "on" : ""}`} onClick={() => { setSubject(s); setOpenTopic(null); }}>
            <span>{SUBJECT_ICON[s]} {s}</span><small>{count(classLevel, s)} files</small>
          </button>
        ))}
      </div>

      <div className="mt-bar">
        <input className="sf-select mt-search" placeholder={`Search Class ${classLevel} ${subject} topics or files…`} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search study material" />
        {!loading && topics.length > 0 && <span className="mt-cover"><b>{covered}</b>/{topics.length} topics have material</span>}
      </div>

      {loading && <p className="muted" role="status">Loading study material...</p>}
      {message && <p className="muted" role="status">{message}</p>}
      {!loading && !message && topics.length === 0 && <div className="sf-card" style={{ marginTop: 14 }}>No topics match your search.</div>}

      <div className="mt-topics">
        {topics.map((t) => {
          const open = openTopic === t.name;
          const nb = t.items.filter((m) => levelOf(m) === "basic").length;
          const nt = t.items.length - nb;
          return (
            <div key={t.name} className={`mt-topic ${open ? "open" : ""} ${t.items.length ? "" : "empty"}`}>
              <button type="button" className="mt-head" aria-expanded={open} onClick={() => toggleTopic(t.name, t.items)}>
                <span className="mt-num">{t.name === GENERAL_TOPIC ? "★" : String(t.index).padStart(2, "0")}</span>
                <span className="mt-name">{t.name}<small>{t.items.length ? `${t.items.length} file${t.items.length > 1 ? "s" : ""}` : "Material coming soon"}</small></span>
                {t.items.length > 0 && (<>
                  <span className="mt-chip basic" title="Basic">{LEVEL_ICON.basic} {nb}</span>
                  <span className="mt-chip brain_teaser" title="Brain Teasers">{LEVEL_ICON.brain_teaser} {nt}</span>
                </>)}
                <span className="mt-caret" aria-hidden>⌄</span>
              </button>

              {open && (
                <div className="mt-body">
                  <div className="mt-seg" role="tablist" aria-label="Level">
                    {MATERIAL_LEVELS.map((l) => {
                      const n = t.items.filter((m) => levelOf(m) === l).length;
                      return (
                        <button key={l} type="button" role="tab" aria-selected={level === l} className={`${l} ${level === l ? "on" : ""}`} onClick={() => setLevel(l)}>
                          <b>{LEVEL_ICON[l]} {LEVEL_LABEL[l]} <em>{n}</em></b>
                          <small>{LEVEL_HINT[l]}</small>
                        </button>
                      );
                    })}
                  </div>

                  {visible.length === 0 ? (
                    <p className="mt-none">No {LEVEL_LABEL[level].toLowerCase()} for this topic yet. Check back soon.</p>
                  ) : (
                    <div className="mt-grid">
                      {visible.map((m) => {
                        const kind = fileKind(m.file_type, m.file_name);
                        const l = links[m.id];
                        return (
                          <article className={`mt-card ${level}`} key={m.id}>
                            {kind === "image" && l ? (
                              <button type="button" className="mt-thumb" onClick={() => setPreview(l.view)} aria-label={`View ${m.title}`}><img src={l.view} alt={m.title} loading="lazy" /></button>
                            ) : (
                              <div className="mt-icon">{KIND_ICON[kind]}<span>{m.file_name.split(".").pop()?.toUpperCase()}</span></div>
                            )}
                            <h3>{m.title}</h3>
                            {m.description && <p className="muted">{m.description}</p>}
                            <p className="muted mt-meta">{prettySize(m.file_size)}</p>
                            {kind === "video" && l && <video controls preload="metadata" src={l.view} className="mt-media" />}
                            {kind === "audio" && l && <audio controls preload="none" src={l.view} className="mt-media" />}
                            <div className="sf-row mt-actions">
                              {l ? (<>
                                {kind === "image"
                                  ? <button type="button" className="btn small" onClick={() => setPreview(l.view)}>View</button>
                                  : <a className="btn small" href={l.view} target="_blank" rel="noreferrer">Open</a>}
                                <a className="btn small primary" href={l.download} download={m.file_name}>Download</a>
                              </>) : <span className="muted">Preparing link…</span>}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {preview && (
        <div className="mt-lightbox" role="dialog" aria-modal="true" onClick={() => setPreview(null)}>
          <img src={preview} alt="Preview" />
          <button type="button" className="btn small" onClick={() => setPreview(null)}>Close</button>
        </div>
      )}
    </StudentFrame>
  );
}

const css = `
.mt-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px}
.mt-tabs.sub{margin-top:10px}
.mt-tab{display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px;border-radius:14px;border:1px solid var(--line,#ffffff1f);background:var(--panel,#11152b);color:inherit;font:inherit;cursor:pointer;transition:.2s}
.mt-tab small{color:var(--muted,#a5a9c7);font-size:12px}
.mt-tab.on{border-color:#f2c46d;background:linear-gradient(135deg,#f2c46d26,#9c83ff26)}
.mt-tab:hover{border-color:#f2c46d99}
.mt-bar{display:flex;gap:12px;align-items:center;margin-top:14px;flex-wrap:wrap}
.mt-search{flex:1;min-width:220px;box-sizing:border-box}
.mt-cover{font-size:13px;color:var(--muted,#a5a9c7)}
.mt-cover b{color:#f2c46d;font-size:16px}
.mt-topics{display:flex;flex-direction:column;gap:10px;margin-top:16px}
.mt-topic{border:1px solid var(--line,#ffffff16);border-radius:18px;background:linear-gradient(150deg,#ffffff0a,#ffffff03);overflow:hidden;transition:border-color .25s,box-shadow .25s}
.mt-topic:hover{border-color:#f2c46d66}
.mt-topic.open{border-color:#f2c46d;box-shadow:0 18px 50px -24px #9c83ff}
.mt-topic.empty .mt-name{opacity:.6}
.mt-head{width:100%;display:flex;align-items:center;gap:14px;padding:14px 18px;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer}
.mt-num{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#9c83ff33,#f2c46d2b);border:1px solid #ffffff1f;font-weight:700;font-size:13px;color:#f7d58c;font-family:'Space Grotesk',sans-serif}
.mt-name{flex:1;display:flex;flex-direction:column;font-weight:600;font-size:16px}
.mt-name small{font-weight:400;font-size:12px;color:var(--muted,#a5a9c7)}
.mt-chip{font-size:12px;padding:3px 9px;border-radius:99px;border:1px solid #ffffff1a;white-space:nowrap}
.mt-chip.basic{color:#86efac;background:#4ade8014}
.mt-chip.brain_teaser{color:#d8b4fe;background:#c084fc18}
.mt-caret{font-size:20px;color:var(--muted,#a5a9c7);transition:transform .25s}
.mt-topic.open .mt-caret{transform:rotate(180deg);color:#f2c46d}
.mt-body{padding:2px 18px 18px;animation:mtIn .3s cubic-bezier(.2,.8,.2,1)}
@keyframes mtIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.mt-seg{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.mt-seg button{display:flex;flex-direction:column;gap:2px;text-align:left;padding:12px 14px;border-radius:14px;border:1px solid #ffffff1a;background:#ffffff06;color:inherit;font:inherit;cursor:pointer;transition:.2s}
.mt-seg button small{color:var(--muted,#a5a9c7);font-size:12px}
.mt-seg button em{font-style:normal;font-size:12px;margin-left:4px;padding:1px 8px;border-radius:99px;background:#ffffff14}
.mt-seg button.basic.on{border-color:#4ade80;background:linear-gradient(135deg,#4ade8026,#4ade8008)}
.mt-seg button.brain_teaser.on{border-color:#c084fc;background:linear-gradient(135deg,#c084fc2e,#f2c46d10)}
.mt-none{color:var(--muted,#a5a9c7);margin:16px 2px 0}
.mt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-top:14px}
.mt-card{display:flex;flex-direction:column;gap:6px;padding:14px;border-radius:16px;background:var(--panel,#11152b);border:1px solid var(--line,#ffffff16);border-top:3px solid #4ade80;transition:transform .2s}
.mt-card.brain_teaser{border-top-color:#c084fc}
.mt-card:hover{transform:translateY(-3px)}
.mt-card h3{margin:0;font-size:16px}
.mt-card p{margin:0}
.mt-icon{display:flex;align-items:center;gap:10px;font-size:34px;line-height:1}
.mt-icon span{font-size:11px;letter-spacing:.5px;padding:3px 8px;border-radius:8px;background:#ffffff10;color:var(--muted,#a5a9c7)}
.mt-thumb{padding:0;border:0;background:none;cursor:zoom-in}
.mt-thumb img{width:100%;height:150px;object-fit:cover;border-radius:10px;display:block}
.mt-meta{font-size:12px}
.mt-media{width:100%;border-radius:10px}
.mt-actions{margin-top:auto;padding-top:6px}
.mt-lightbox{position:fixed;inset:0;z-index:50;background:#000d;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px}
.mt-lightbox img{max-width:100%;max-height:85vh;border-radius:12px}
@media(max-width:700px){.mt-tabs{grid-template-columns:repeat(2,1fr)}.mt-seg{grid-template-columns:1fr}.mt-head{flex-wrap:wrap;gap:10px}.mt-name{min-width:60%}}
`;
