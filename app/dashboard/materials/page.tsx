"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import StudentFrame from "@/components/StudentFrame";
import { createClient } from "@/lib/supabase/client";
import { batchById, readSavedBatch } from "@/lib/batches";
import {
  KIND_ICON,
  MATERIAL_CLASSES,
  MATERIAL_SELECT,
  MATERIAL_SUBJECTS,
  STUDY_MATERIALS_BUCKET,
  SUBJECT_ICON,
  classLabel,
  fileKind,
  prettySize,
  type MaterialClass,
  type MaterialSubject,
  type StudyMaterial,
} from "@/lib/study-materials";

type Links = { view: string; download: string };

export default function StudyMaterialPage() {
  const router = useRouter();
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [classLevel, setClassLevel] = useState<MaterialClass>("11");
  const [subject, setSubject] = useState<MaterialSubject>("Physics");
  const [search, setSearch] = useState("");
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
        const { data, error } = await s.from("study_materials").select(MATERIAL_SELECT).eq("published", true).order("created_at", { ascending: false });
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

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => m.class_level === classLevel && m.subject === subject && (!q || `${m.title} ${m.chapter} ${m.description} ${m.file_name}`.toLowerCase().includes(q)));
  }, [materials, classLevel, subject, search]);

  // Group by chapter; files without a chapter go under "General".
  const groups = useMemo(() => {
    const map = new Map<string, StudyMaterial[]>();
    for (const m of shown) {
      const key = m.chapter.trim() || "General";
      map.set(key, [...(map.get(key) ?? []), m]);
    }
    return [...map.entries()];
  }, [shown]);

  // Signed links for what's on screen (valid 1 hour).
  useEffect(() => {
    const need = shown.filter((m) => !links[m.id]);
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
  }, [shown, links]);

  const count = (c: MaterialClass, s?: MaterialSubject) => materials.filter((m) => m.class_level === c && (!s || m.subject === s)).length;

  return (
    <StudentFrame pill="STUDY MATERIAL" title="Study material" subtitle="Pick your class and subject, then open or download any file.">
      <style>{css}</style>
      <div className="mt-tabs" role="tablist" aria-label="Class">
        {MATERIAL_CLASSES.map((c) => (
          <button key={c} type="button" role="tab" aria-selected={c === classLevel} className={`mt-tab ${c === classLevel ? "on" : ""}`} onClick={() => setClassLevel(c)}>
            <b>Class {c}</b><small>{classLabel(c).split(" · ")[1]} · {count(c)}</small>
          </button>
        ))}
      </div>
      <div className="mt-tabs sub" role="tablist" aria-label="Subject">
        {MATERIAL_SUBJECTS.map((s) => (
          <button key={s} type="button" role="tab" aria-selected={s === subject} className={`mt-tab ${s === subject ? "on" : ""}`} onClick={() => setSubject(s)}>
            <span>{SUBJECT_ICON[s]} {s}</span><small>{count(classLevel, s)} files</small>
          </button>
        ))}
      </div>
      <input className="sf-select mt-search" placeholder={`Search Class ${classLevel} ${subject}…`} value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search study material" />

      {loading && <p className="muted" role="status">Loading study material...</p>}
      {message && <p className="muted" role="status">{message}</p>}
      {!loading && !message && shown.length === 0 && (
        <div className="sf-card" style={{ marginTop: 14 }}>No material for Class {classLevel} {subject} yet. Check back soon.</div>
      )}

      {groups.map(([chapter, items]) => (
        <section key={chapter}>
          <h2 className="sf-day">{chapter}</h2>
          <div className="sf-grid">
            {items.map((m) => {
              const kind = fileKind(m.file_type, m.file_name);
              const l = links[m.id];
              return (
                <article className="sf-card" key={m.id}>
                  {kind === "image" && l ? (
                    <button type="button" className="mt-thumb" onClick={() => setPreview(l.view)} aria-label={`View ${m.title}`}><img src={l.view} alt={m.title} loading="lazy" /></button>
                  ) : (
                    <div className="mt-icon">{KIND_ICON[kind]}</div>
                  )}
                  <h3>{m.title}</h3>
                  {m.description && <p className="muted">{m.description}</p>}
                  <p className="muted mt-meta">{m.file_name.split(".").pop()?.toUpperCase()} · {prettySize(m.file_size)}</p>
                  {kind === "video" && l && <video controls preload="metadata" src={l.view} className="mt-media" />}
                  {kind === "audio" && l && <audio controls preload="none" src={l.view} className="mt-media" />}
                  <div className="sf-row">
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
        </section>
      ))}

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
.mt-search{width:100%;box-sizing:border-box;margin-top:14px}
.mt-icon{font-size:38px;line-height:1}
.mt-thumb{padding:0;border:0;background:none;cursor:zoom-in;align-self:stretch}
.mt-thumb img{width:100%;height:170px;object-fit:cover;border-radius:10px;display:block}
.mt-meta{font-size:12px}
.mt-media{width:100%;border-radius:10px}
.mt-lightbox{position:fixed;inset:0;z-index:50;background:#000d;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px}
.mt-lightbox img{max-width:100%;max-height:85vh;border-radius:12px}
@media(max-width:700px){.mt-tabs{grid-template-columns:repeat(2,1fr)}}
`;
