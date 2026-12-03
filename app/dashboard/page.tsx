"use client";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, ClipboardCheck, FileText, Flame, LayoutDashboard, Library, ListChecks, Plus, Search, Settings, ShieldCheck, Sparkles, StickyNote, Target, Timer, Trash2, Video, TrendingUp, Orbit, Radio, FolderOpen } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import ProfileMenu from "@/components/ProfileMenu";
import TwinkleStars from "@/components/TwinkleStars";
import StudyOath from "@/components/StudyOath";
import LiveNowBanner from "@/components/LiveNowBanner";
import { batchById, boardsFor, readSavedBatch } from "@/lib/batches";

function BatchChip() {
  const [label, setLabel] = useState("Vidya Akadosh");
  useEffect(() => {
    const saved = readSavedBatch();
    const b = batchById(saved?.batch);
    if (b && saved) setLabel(`${b.name} · ${boardsFor(b.classLevel).find(x => x.id === saved.board)?.name ?? ""}`);
  }, []);
  return <Link href="/" className="ds-batch" title="Change batch">✦ {label}</Link>;
}

type StudyItem = { id: string; title: string; body: string; kind: "goal" | "note"; created_at: string };

const t = { morning: "Good Morning", afternoon: "Good Afternoon", evening: "Good Evening", student: "Student", search: "Search everything…", today: "Today's Goal", entries: "entries", streak: "Study Streak", days: "Days", week: "This Week's Progress", cont: "Continue Learning", open: "Open", first: "Add your first goal or note below.", subjects: "Subjects", ach: "Achievements", space: "Your study space", add: "Add a goal or note", saved: "Your saved entries", empty: "Nothing here yet. Add your first goal or note.", soon: "Soon", goal: "Study goal", note: "Study note", save: "Save to my account", saving: "Saving…", type: "Entry type", title: "Title", details: "Details", mention: "mentions" };
const NAV = [
  { en: "Dashboard", icon: LayoutDashboard, href: "/dashboard" },
  { en: "Syllabus", icon: BookOpen, href: "/dashboard/syllabus" },
  { en: "Videos", icon: Video, href: "/dashboard/videos" },
  { en: "Live Class", icon: Radio, href: "/dashboard/live" },
  { en: "Class Notes", icon: FileText, href: "/dashboard/notes" },
  { en: "Study Material", icon: FolderOpen, href: "/dashboard/materials" },
  { en: "DPP", icon: ListChecks, href: "/dashboard/dpp" },
  { en: "Question Bank", icon: Library, href: "/dashboard/question-bank" },
  { en: "PYQ Zone", icon: Orbit, href: "/dashboard/pyq-zone" },
  { en: "Notes", icon: StickyNote, href: "#space" },
  { en: "Ask Cosmo", icon: Sparkles, href: "/dashboard/ask-ai" },
  { en: "Quiz", icon: Target, href: "/dashboard/quiz" },
  { en: "Tests", icon: ClipboardCheck, href: "/dashboard/tests" },
  { en: "Focus Timer", icon: Timer, href: "/dashboard/focus" },
  { en: "Progress", icon: TrendingUp, href: "/dashboard/progress" },
  { en: "Settings", icon: Settings, href: "/profile" },
  { en: "Admin login", icon: ShieldCheck, href: "/admin/login" },
];
const SUBJECTS = [
  { name: "Physics", icon: "⚛️", key: "physics" },
  { name: "Chemistry", icon: "🧪", key: "chem" },
  { name: "Mathematics", icon: "📐", key: "math" },
  { name: "Biology", icon: "🧬", key: "bio" },
];
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export default function Dashboard() {
  const [items, setItems] = useState<StudyItem[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"goal" | "note">("goal");
  const [message, setMessage] = useState("Loading your workspace…");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const router = useRouter();

  async function load() {
    try {
      const s = createClient();
      const { data: { user }, error: userError } = await s.auth.getUser();
      if (userError || !user) { router.replace("/auth"); return; }
      const { data: p } = await s.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
      const full = p?.full_name || (user.user_metadata?.display_name as string) || "";
      setName(full.trim().split(" ")[0] || "");
      const { data, error } = await s.from("study_items").select("*").order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      setItems(((data || []) as Partial<StudyItem>[]).map(r => ({ id: String(r.id), title: r.title || "", body: r.body || "", kind: r.kind === "note" ? "note" : "goal", created_at: r.created_at || new Date().toISOString() })));
      setMessage("");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Unable to load study data."); }
  }
  useEffect(() => { void load(); }, []);

  async function add(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      const s = createClient();
      const { data: { user } } = await s.auth.getUser();
      if (!user) { router.replace("/auth"); return; }
      // Older databases have no "body" column: save without it rather than failing.
      let res = await s.from("study_items").insert({ user_id: user.id, title: title.trim(), body: body.trim(), kind }).select("*").single();
      if (res.error && /body/.test(res.error.message)) res = await s.from("study_items").insert({ user_id: user.id, title: (body.trim() ? `${title.trim()} — ${body.trim()}` : title.trim()).slice(0, 500), kind }).select("*").single();
      if (res.error) throw new Error(res.error.message);
      const r = res.data as Partial<StudyItem>;
      setItems(old => [{ id: String(r.id), title: r.title || "", body: r.body || "", kind: r.kind === "note" ? "note" : "goal", created_at: r.created_at || new Date().toISOString() }, ...old]); setTitle(""); setBody(""); setMessage("Saved to your account.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save this item."); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    const s = createClient();
    const { error } = await s.from("study_items").delete().eq("id", id);
    if (error) { setMessage(error.message); return; }
    setItems(old => old.filter(x => x.id !== id));
  }

  const stats = useMemo(() => {
    const days = new Set(items.map(i => dayKey(new Date(i.created_at))));
    const now = new Date();
    const last7 = Array.from({ length: 7 }, (_, n) => { const d = new Date(now); d.setDate(now.getDate() - (6 - n)); return days.has(dayKey(d)); });
    let streak = 0; const d = new Date(now);
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
    while (days.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
    const today = items.filter(i => dayKey(new Date(i.created_at)) === dayKey(now)).length;
    const week = items.filter(i => now.getTime() - new Date(i.created_at).getTime() < 7 * 864e5).length;
    return { last7, streak, today, weekPct: Math.min(100, Math.round((week / 10) * 100)) };
  }, [items]);

  const goals = items.filter(i => i.kind === "goal").length;
  const notes = items.length - goals;
  const achievements = [
    { label: "First entry", on: items.length >= 1 }, { label: "5 Goals Saved", on: goals >= 5 },
    { label: "Note Taker", on: notes >= 3 }, { label: "3 Day Streak", on: stats.streak >= 3 },
    { label: "7 Day Streak", on: stats.streak >= 7 }, { label: "10 Entries", on: items.length >= 10 },
  ];
  const hour = new Date().getHours();
  const hello = hour < 12 ? t.morning : hour < 17 ? t.afternoon : t.evening;
  const latest = items[0];
  const shown = items.filter(i => (i.title + " " + i.body).toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="ds-shell">
      <style>{css}</style>
      <StudyOath />
      <TwinkleStars />
      <aside className="ds-side">
        <Link href="/" className="ds-logo"><img className="ds-mark" src="/logo.png" alt="StudAstra" /><b>StudAstra</b></Link>
        <nav className="ds-nav">
          {NAV.map(n => {
            const Icon = n.icon; const label = n.en;
            return n.href
              ? <Link key={n.en} href={n.href} className={`ds-link ${n.en === "Dashboard" ? "on" : ""}`}><Icon size={17} />{label}</Link>
              : <div key={n.en} className="ds-link off" aria-disabled="true"><Icon size={17} />{label}<em>{t.soon}</em></div>;
          })}
        </nav>
        <div className="ds-tag"><b>PCMB only</b><span>Physics • Chemistry • Mathematics • Biology</span></div>
      </aside>

      <div className="ds-main">
        <header className="ds-top">
          <label className="ds-search"><Search size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} /></label>
          <BatchChip />
          <ProfileMenu className="ds-pm" />
        </header>

        <main className="ds-page">
          <LiveNowBanner />
          <section className="ds-hero">
            <div className="ds-hero-text">
              <p className="ds-eyebrow">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p>
              <h1 className="ds-hello">{hello}, <span>{name || t.student}</span></h1>
              <p className="ds-lead">{stats.streak > 0 ? `${stats.streak} day streak. Keep the flame alive today! 🔥` : "One small step today. Pick where to start 👇"}</p>
            </div>
            <img className="ds-hero-astra" src="/astra/cheer.webp" alt="Cosmo" />
          </section>

          <section className="ds-today" aria-label="Today's work">
            <Link href="/dashboard/tests" className="ds-big-card t1"><span className="ds-ico"><ClipboardCheck size={26} /></span><b>Take a test</b><small>Real exam screen, instant result sheet</small><em>Start <ArrowRight size={15} /></em></Link>
            <Link href="/dashboard/videos" className="ds-big-card t2"><span className="ds-ico"><Video size={26} /></span><b>Watch a lesson</b><small>Chapter-wise videos in English and Bangla</small><em>Watch <ArrowRight size={15} /></em></Link>
            <Link href="/dashboard/ask-ai" className="ds-big-card t3"><span className="ds-ico"><Sparkles size={26} /></span><b>Ask Cosmo</b><small>Stuck on a doubt? Cosmo explains step by step</small><em>Ask <ArrowRight size={15} /></em></Link>
          </section>

          <section className="ds-quick" aria-label="More">
            <Link href="/dashboard/syllabus"><BookOpen size={16} />Syllabus</Link>
            <Link href="/dashboard/notes"><FileText size={16} />Class notes</Link>
            <Link href="/dashboard/materials"><FolderOpen size={16} />Study material</Link>
            <Link href="/dashboard/pyq-zone"><Orbit size={16} />PYQ Zone</Link>
            <Link href="/dashboard/focus"><Timer size={16} />Focus timer</Link>
          </section>
          {message && <p className="ds-msg" role="status">{message}</p>}

          <section className="ds-cards3">
            <div className="ds-card"><p className="ds-k">{t.today}</p><p className="ds-big">{stats.today}<small> / 3 {t.entries}</small></p><div className="ds-bar"><i style={{ width: `${Math.min(100, (stats.today / 3) * 100)}%` }} /></div></div>
            <div className="ds-card"><p className="ds-k">{t.streak}</p><p className="ds-big"><Flame size={22} color="#f59e0b" /> {stats.streak} {t.days}</p><div className="ds-dots">{stats.last7.map((on, n) => <i key={n} className={on ? "on" : ""} />)}</div></div>
            <div className="ds-card"><p className="ds-k">{t.week}</p><p className="ds-big">{stats.weekPct}%</p><div className="ds-bar"><i style={{ width: `${stats.weekPct}%` }} /></div></div>
          </section>

          <section className="ds-card ds-continue">
            <div><p className="ds-k">{t.cont}</p><p className="ds-big" style={{ fontSize: 22 }}>{latest ? latest.title : "✦ StudAstra"}</p><p className="ds-k" style={{ margin: 0 }}>{latest ? `${latest.kind === "goal" ? t.goal : t.note} • ${new Date(latest.created_at).toLocaleDateString()}` : t.first}</p></div>
            <a href="#space" className="ds-go">{t.open} <ArrowRight size={16} /></a>
          </section>

          <h2 className="ds-h2">{t.subjects}</h2>
          <section className="ds-cards4">
            {SUBJECTS.map(s => {
              const n = items.filter(i => (i.title + " " + i.body).toLowerCase().includes(s.key)).length;
              return <div key={s.name} className="ds-card"><p className="ds-emoji">{s.icon}</p><p className="ds-big" style={{ fontSize: 19 }}>{s.name}</p><div className="ds-bar"><i style={{ width: `${items.length ? (n / items.length) * 100 : 0}%` }} /></div><p className="ds-k" style={{ margin: "8px 0 0" }}>{n} {t.mention}</p></div>;
            })}
          </section>

          <section className="ds-card">
            <p className="ds-k" style={{ color: "#f4f1ff", fontWeight: 600 }}>{t.ach}</p>
            <div className="ds-chips">{achievements.map(a => <span key={a.label} className={a.on ? "on" : ""}>{a.label}</span>)}</div>
          </section>

          <h2 className="ds-h2" id="space">{t.space}</h2>
          <section className="ds-two">
            <div className="ds-card">
              <h3 className="ds-h3">{t.add}</h3>
              <form onSubmit={add} className="ds-form">
                <label htmlFor="kind">{t.type}</label>
                <select id="kind" value={kind} onChange={e => setKind(e.target.value as "goal" | "note")}><option value="goal">{t.goal}</option><option value="note">{t.note}</option></select>
                <label htmlFor="title">{t.title}</label>
                <input id="title" value={title} onChange={e => setTitle(e.target.value)} maxLength={160} placeholder="e.g. Revise cell biology" required />
                <label htmlFor="body">{t.details}</label>
                <textarea id="body" rows={4} value={body} onChange={e => setBody(e.target.value)} maxLength={10000} placeholder="Write a few details…" />
                <button className="ds-go" disabled={busy}><Plus size={16} />{busy ? t.saving : t.save}</button>
              </form>
            </div>
            <div className="ds-card">
              <h3 className="ds-h3">{t.saved}</h3>
              {shown.length === 0 ? <p className="ds-k">{t.empty}</p> : shown.map(item => (
                <article className="ds-item" key={item.id}>
                  <div><b>{item.title}</b><p className="ds-k" style={{ margin: "2px 0" }}>{item.kind === "goal" ? t.goal : t.note} • {new Date(item.created_at).toLocaleDateString()}</p>{item.body && <p style={{ margin: "6px 0 0", whiteSpace: "pre-wrap", fontSize: 14 }}>{item.body}</p>}</div>
                  <button aria-label={"Delete " + item.title} onClick={() => void remove(item.id)}><Trash2 size={15} /></button>
                </article>
              ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

const css = `
.ds-shell{position:relative;display:flex;min-height:100vh;background:radial-gradient(ellipse at 75% -10%,#2a1f66 0%,transparent 45%),radial-gradient(ellipse at 0% 60%,#132a55 0%,transparent 40%),#080a1c;color:#f4f1ff;font-family:"DM Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.ds-side{width:248px;flex-shrink:0;position:sticky;top:0;z-index:1;height:100vh;box-sizing:border-box;padding:16px 12px;display:flex;flex-direction:column;gap:18px;background:rgba(9,11,28,.78);backdrop-filter:blur(12px);border-right:1px solid rgba(255,255,255,.07)}
.ds-logo{display:flex;align-items:center;gap:10px;padding:6px 8px;color:#fff;text-decoration:none;font-size:20px;font-family:"Space Grotesk",sans-serif}
.ds-mark{width:42px;height:42px;border-radius:50%;object-fit:cover;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#123846,#0a1a24);border:1px solid rgba(242,196,109,.45);color:#f2c46d}
.ds-nav{display:flex;flex-direction:column;gap:4px;flex:1;overflow:auto}
.ds-link{display:flex;align-items:center;gap:12px;padding:11px 14px;border-radius:999px;color:rgba(244,241,255,.72);font-size:15px;text-decoration:none;border:1px solid transparent}
.ds-link:hover{color:#fff;background:rgba(255,255,255,.05)}
.ds-link.on{color:#fff;background:linear-gradient(90deg,rgba(242,196,109,.16),rgba(124,92,255,.1));border-color:rgba(242,196,109,.4)}
.ds-link.off{opacity:.5;cursor:default}.ds-link.off:hover{background:none;color:rgba(244,241,255,.72)}
.ds-link em{margin-left:auto;font-style:normal;font-size:10px;padding:2px 7px;border-radius:99px;background:rgba(255,255,255,.08)}
.ds-tag{padding:14px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);font-size:12px;color:rgba(244,241,255,.65);display:flex;flex-direction:column;gap:6px}
.ds-tag b{font-size:15px;color:#fff}
.ds-main{flex:1;min-width:0;position:relative;z-index:1}
.ds-batch{flex-shrink:0;font-size:13px;padding:7px 14px;border-radius:999px;color:#ffe2a3;text-decoration:none;border:1px solid rgba(242,196,109,.4);background:linear-gradient(90deg,rgba(242,196,109,.12),rgba(139,123,255,.12));white-space:nowrap}
.ds-batch:hover{border-color:#f2c46d}
@media(max-width:560px){.ds-batch{display:none}}
.ds-top{display:flex;align-items:center;gap:14px;padding:12px 28px;border-bottom:1px solid rgba(255,255,255,.06)}
.ds-search{flex:1;max-width:420px;display:flex;align-items:center;gap:10px;padding:10px 16px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);color:rgba(244,241,255,.6)}
.ds-search input{flex:1;background:none;border:0;outline:0;color:#f4f1ff;font-size:14px;font-family:inherit;min-width:0}
.ds-pm{position:relative;margin-left:auto}
.ds-page{max-width:1120px;margin:0 auto;padding:26px 28px 70px}
.ds-hero{position:relative;display:flex;align-items:center;justify-content:space-between;gap:20px;padding:30px 34px;margin-bottom:24px;border-radius:28px;background:linear-gradient(120deg,rgba(124,92,255,.22),rgba(242,196,109,.1) 70%,rgba(255,255,255,.02));border:1px solid rgba(164,139,255,.3);overflow:hidden;animation:dsIn .6s cubic-bezier(.2,.8,.2,1) both}
.ds-hero:before{content:"";position:absolute;right:-60px;top:-80px;width:280px;height:280px;border-radius:50%;background:radial-gradient(circle,rgba(242,196,109,.25),transparent 70%);pointer-events:none}
.ds-eyebrow{margin:0 0 6px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#f2c46d}
.ds-hello{font-size:40px;line-height:1.1;margin:0 0 10px;font-weight:700;font-family:"Space Grotesk",sans-serif;letter-spacing:-1px}
.ds-hello span{background:linear-gradient(100deg,#f7d58c,#b9a6ff);-webkit-background-clip:text;background-clip:text;color:transparent}
.ds-lead{margin:0;font-size:16px;color:rgba(244,241,255,.75)}
.ds-hero-astra{position:relative;width:150px;height:150px;object-fit:contain;margin:-20px -6px -30px 0;filter:drop-shadow(0 10px 24px rgba(124,92,255,.55));animation:dsFloat 4s ease-in-out infinite}
.ds-today{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-bottom:18px}
.ds-big-card{position:relative;display:flex;flex-direction:column;gap:6px;padding:26px 24px 22px;border-radius:24px;text-decoration:none;color:#fff;border:1px solid rgba(255,255,255,.1);background:linear-gradient(160deg,var(--c1),rgba(255,255,255,.02) 75%);overflow:hidden;transition:transform .3s cubic-bezier(.2,.8,.2,1),box-shadow .3s,border-color .3s;animation:dsIn .6s cubic-bezier(.2,.8,.2,1) both}
.ds-big-card.t1{--c1:rgba(242,196,109,.2);--c2:#f2c46d;animation-delay:.08s}.ds-big-card.t2{--c1:rgba(124,92,255,.25);--c2:#b9a6ff;animation-delay:.16s}.ds-big-card.t3{--c1:rgba(95,227,240,.16);--c2:#5fe3f0;animation-delay:.24s}
.ds-big-card:hover{transform:translateY(-5px);border-color:var(--c2);box-shadow:0 22px 50px -20px var(--c2)}
.ds-ico{width:52px;height:52px;border-radius:16px;display:grid;place-items:center;margin-bottom:10px;color:var(--c2);background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1)}
.ds-big-card b{font-size:20px;font-family:"Space Grotesk",sans-serif}
.ds-big-card small{font-size:13px;color:rgba(244,241,255,.65);line-height:1.5}
.ds-big-card em{margin-top:12px;font-style:normal;font-weight:600;font-size:14px;color:var(--c2);display:inline-flex;align-items:center;gap:6px}
.ds-quick{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:28px}
.ds-quick a{display:inline-flex;align-items:center;gap:8px;padding:9px 16px;border-radius:999px;color:rgba(244,241,255,.85);text-decoration:none;font-size:14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);transition:.2s}
.ds-quick a:hover{color:#fff;border-color:rgba(242,196,109,.5);background:rgba(242,196,109,.1)}
@keyframes dsIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes dsFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.ds-msg{padding:10px 14px;border-radius:12px;background:rgba(124,92,255,.12);border:1px solid rgba(164,139,255,.3);font-size:14px}
.ds-card{box-sizing:border-box;padding:24px;border-radius:22px;background:linear-gradient(160deg,rgba(255,255,255,.06),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.09);backdrop-filter:blur(8px);transition:transform .3s cubic-bezier(.2,.8,.2,1),border-color .3s,box-shadow .3s;animation:dsIn .6s cubic-bezier(.2,.8,.2,1) both}
.ds-card:hover{transform:translateY(-3px);border-color:rgba(242,196,109,.3);box-shadow:0 18px 40px -18px rgba(124,92,255,.5)}
.ds-cards3{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-bottom:20px}
.ds-shortcuts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:-4px 0 18px}
.ds-shortcut{display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none;border-color:rgba(34,211,238,.22)}
.ds-shortcut span{display:flex;flex:1;flex-direction:column;gap:3px}
.ds-shortcut small{font-size:12px;color:rgba(244,241,255,.6)}
.ds-cards4{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;margin-bottom:20px}
.ds-two{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.ds-k{margin:0 0 6px;font-size:13px;color:rgba(244,241,255,.6)}
.ds-big{margin:0 0 12px;font-size:30px;font-weight:700;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ds-big small{font-size:14px;color:rgba(244,241,255,.55);font-weight:500}
.ds-bar{height:8px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden}
.ds-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#7c5cff,#f2c46d);transition:width .8s cubic-bezier(.2,.8,.2,1)}
.ds-dots{display:grid;grid-template-columns:repeat(7,1fr);gap:8px}
.ds-dots i{height:22px;border-radius:99px;background:rgba(255,255,255,.07)}
.ds-dots i.on{background:linear-gradient(180deg,#f2c46d,#e09a3a);box-shadow:0 0 10px rgba(242,196,109,.4)}
.ds-continue{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:8px;border-color:rgba(242,196,109,.3);box-shadow:0 0 40px rgba(242,196,109,.06)}
.ds-continue .ds-big{margin-bottom:6px}
.ds-go{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 20px;border:0;border-radius:12px;background:linear-gradient(135deg,#f7d58c,#f2c46d);color:#2a1d03;font-weight:700;box-shadow:0 8px 24px -8px rgba(242,196,109,.6);transition:transform .2s;font-size:15px;text-decoration:none;cursor:pointer;font-family:inherit;white-space:nowrap}
.ds-go:disabled{opacity:.6}
.ds-go:hover{transform:translateY(-2px)}
.ds-h2{font-size:20px;margin:40px 0 16px;font-family:"Space Grotesk",sans-serif;font-weight:600}
.ds-h3{margin:0 0 14px;font-size:17px}
.ds-emoji{font-size:26px;margin:0 0 12px}
.ds-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.ds-chips span{padding:6px 14px;border-radius:99px;font-size:13px;color:rgba(244,241,255,.4);border:1px solid rgba(255,255,255,.08)}
.ds-chips span.on{color:#2a1d03;border-color:#f2c46d;background:#f2c46d;font-weight:600}
.ds-form{display:flex;flex-direction:column;gap:8px}
.ds-form label{font-size:13px;color:rgba(244,241,255,.7)}
.ds-form input,.ds-form select,.ds-form textarea{box-sizing:border-box;width:100%;padding:11px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(5,6,20,.6);color:#f4f1ff;font-size:15px;font-family:inherit}
.ds-form input:focus,.ds-form select:focus,.ds-form textarea:focus{outline:2px solid rgba(242,196,109,.5)}
.ds-form .ds-go{margin-top:8px}
.ds-item{display:flex;justify-content:space-between;gap:12px;padding:14px 0;border-top:1px solid rgba(255,255,255,.07)}
.ds-item button{align-self:flex-start;background:none;border:1px solid rgba(255,255,255,.12);border-radius:10px;color:rgba(244,241,255,.7);padding:7px;cursor:pointer}
.ds-item button:hover{color:#fff;border-color:#f2c46d}
@media(max-width:1000px){.ds-cards4{grid-template-columns:repeat(2,1fr)}}
@media(max-width:860px){.ds-shell{flex-direction:column}.ds-side{width:100%;height:auto;position:sticky;top:0;z-index:5;flex-direction:row;align-items:center;gap:8px;padding:8px 10px;border-right:0;border-bottom:1px solid rgba(255,255,255,.07)}.ds-logo{padding:0;flex-shrink:0}.ds-logo b{display:none}.ds-mark{width:34px;height:34px}.ds-tag{display:none}.ds-nav{flex-direction:row;overflow-x:auto;gap:6px;scrollbar-width:none;-webkit-overflow-scrolling:touch}.ds-nav::-webkit-scrollbar{display:none}.ds-link{flex-shrink:0;white-space:nowrap;padding:8px 13px;font-size:13px;gap:7px;background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.08)}.ds-link em{margin-left:4px}.ds-shortcuts{grid-template-columns:1fr}.ds-cards3,.ds-two{grid-template-columns:1fr}.ds-top{padding:12px 16px}.ds-page{padding:20px 16px 60px}.ds-hello{font-size:28px}.ds-hero{padding:22px 20px}.ds-hero-astra{width:96px;height:96px;margin:0}.ds-today{grid-template-columns:1fr;gap:14px}.ds-big-card{padding:20px}.ds-continue{flex-direction:column;align-items:flex-start}}
`;


