"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { cleanTitle } from "@/lib/sections";
import TwinkleStars from "@/components/TwinkleStars";

type Attempt = { id: string; test_id: string; score: number; total: number; completed_at: string; attempted?: number | null; time_taken_seconds?: number | null };

function fmtTime(s?: number | null) {
  if (typeof s !== "number") return "—";
  const m = Math.floor(s / 60); const r = s % 60;
  return m ? `${m} min ${r ? r + " s" : ""}` : `${r} s`;
}

/** One result sheet per attempt: its own page, printable/saveable as a PDF file. */
export default function ResultSheet() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const router = useRouter();
  const [a, setA] = useState<Attempt | null>(null);
  const [title, setTitle] = useState("Practice test");
  const [name, setName] = useState("Student");
  const [attemptNo, setAttemptNo] = useState(1);
  const [msg, setMsg] = useState("Loading your result…");
  const [history, setHistory] = useState<{ id: string; pct: number; n: number }[]>([]);
  const [shared, setShared] = useState("");

  useEffect(() => {
    (async () => {
      const s = createClient();
      const { data: { user } } = await s.auth.getUser();
      if (!user) { router.replace("/auth"); return; }
      setName((user.user_metadata?.display_name as string) || user.email?.split("@")[0] || "Student");
      let res = await s.from("test_attempts").select("id,test_id,score,total,completed_at,attempted,time_taken_seconds").eq("id", attemptId).maybeSingle();
      if (res.error) res = await s.from("test_attempts").select("id,test_id,score,total,completed_at").eq("id", attemptId).maybeSingle();
      const row = res.data as Attempt | null;
      if (!row) { setMsg("This result could not be found."); return; }
      setA(row);
      const t = await s.from("tests").select("title").eq("id", row.test_id).maybeSingle();
      if (t.data?.title) setTitle(cleanTitle(t.data.title));
      const all = await s.from("test_attempts").select("id,completed_at,score,total").eq("test_id", row.test_id).eq("user_id", user.id).order("completed_at");
      const idx = (all.data ?? []).findIndex((x) => x.id === row.id);
      if (idx >= 0) setAttemptNo(idx + 1);
      setHistory((all.data ?? []).map((x, k) => ({ id: x.id, n: k + 1, pct: x.total ? Math.round((x.score / x.total) * 100) : 0 })).slice(-8));
      setMsg("");
    })().catch(() => setMsg("Could not load this result."));
  }, [attemptId, router]);

  const pct = a && a.total ? Math.round((a.score / a.total) * 100) : 0;
  const attempted = typeof a?.attempted === "number" ? a.attempted : null;
  const wrong = attempted !== null && a ? Math.max(0, attempted - a.score) : null;
  const skipped = attempted !== null && a ? Math.max(0, a.total - attempted) : null;
  const acc = attempted ? Math.round(((a?.score ?? 0) / attempted) * 100) : null;
  const grade = pct >= 90 ? "Outstanding 🌟" : pct >= 75 ? "Excellent 🚀" : pct >= 60 ? "Good work 👍" : pct >= 40 ? "Keep going 💪" : "Don't give up 🌱";

  const prev = (() => { const i = history.findIndex((h) => h.id === a?.id); return i > 0 ? history[i - 1].pct : null; })();
  const best = history.length ? Math.max(...history.map((h) => h.pct)) : pct;
  const badges = [
    { on: pct >= 90, icon: "🏆", label: "Topper zone", tip: "90% or more" },
    { on: acc !== null && acc >= 85, icon: "🎯", label: "Sharp shooter", tip: "85%+ accuracy" },
    { on: prev !== null && pct > prev, icon: "📈", label: "Level up", tip: `+${prev !== null ? pct - prev : 0}% from last try` },
    { on: history.length > 1 && pct === best, icon: "⭐", label: "Personal best", tip: "Your best on this test" },
    { on: skipped === 0, icon: "✅", label: "No skips", tip: "Tried every question" },
    { on: attemptNo >= 3, icon: "🔥", label: "Never give up", tip: `${attemptNo} attempts` },
  ].filter((b) => b.on);

  async function share() {
    const text = `I scored ${a?.score}/${a?.total} (${pct}%) on "${title}" on StudAstra! 🚀`;
    const url = typeof window !== "undefined" ? window.location.origin : "";
    try {
      if (navigator.share) { await navigator.share({ title: "My StudAstra result", text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setShared("Copied! Paste it to your friends.");
    } catch { /* closed */ }
  }

  return (
    <main className="rs-page">
      <style>{css}</style>
      <TwinkleStars />
      <div className="rs-wrap">
        <div className="rs-top no-print">
          <Link href="/dashboard/tests#report-card">← All results</Link>
          {a && <div className="rs-acts"><button type="button" className="ghost" onClick={() => void share()}>↗ Share</button><button type="button" onClick={() => window.print()}>⬇ Download PDF</button></div>}
        </div>
        {msg ? <p className="rs-msg">{msg}</p> : a && (
          <article className="rs-sheet">
            <header>
              <div className="rs-brand"><img src="/logo.png" alt="" /><b>StudAstra</b><span>Result Sheet</span></div>
              <div className="rs-id">#{a.id.slice(0, 8).toUpperCase()}</div>
            </header>
            <h1>{title}</h1>
            <p className="rs-sub">{name} · Attempt {attemptNo} · {new Date(a.completed_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
            <div className="rs-main">
              <div className="rs-ring" style={{ ["--p" as string]: pct }}><div><b>{a.score}<small>/{a.total}</small></b><span>{pct}%</span></div></div>
              <div className="rs-grade"><span>Performance</span><b>{grade}</b><img src={pct >= 60 ? "/astra/cheer.webp" : "/astra/idle.webp"} alt="Cosmo" /></div>
            </div>
            <div className="rs-stats">
              <div className="good"><span>Correct</span><b>{a.score}</b></div>
              <div className="bad"><span>Wrong</span><b>{wrong ?? "—"}</b></div>
              <div><span>Skipped</span><b>{skipped ?? "—"}</b></div>
              <div><span>Accuracy</span><b>{acc === null ? "—" : acc + "%"}</b></div>
              <div><span>Time taken</span><b>{fmtTime(a.time_taken_seconds)}</b></div>
            </div>
            {badges.length > 0 && (
              <section className="rs-badges">
                <h2>Badges earned</h2>
                <div>{badges.map((b, i) => <span key={b.label} style={{ animationDelay: `${0.15 * i}s` }}><i>{b.icon}</i><b>{b.label}</b><small>{b.tip}</small></span>)}</div>
              </section>
            )}
            {history.length > 1 && (
              <section className="rs-chart">
                <h2>Your progress on this test</h2>
                <div className="rs-bars">
                  {history.map((h, i) => (
                    <div key={h.id} className={h.id === a.id ? "cur" : ""}>
                      <em>{h.pct}%</em>
                      <i style={{ height: `${Math.max(4, h.pct)}%`, animationDelay: `${0.08 * i}s` }} />
                      <small>#{h.n}</small>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {shared && <p className="rs-shared no-print">{shared}</p>}
            <footer>Generated by StudAstra · studastra-cosmic.vercel.app</footer>
          </article>
        )}
      </div>
    </main>
  );
}

const css = `
.rs-page{position:relative;min-height:100vh;padding:28px 16px 60px;background:radial-gradient(ellipse at 50% 0%,#1d1650 0%,#0a0d2c 55%,#04050f 100%);color:#f2efff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.rs-wrap{position:relative;z-index:1;max-width:760px;margin:0 auto}
.rs-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:16px}
.rs-top a{color:rgba(255,255,255,.7);text-decoration:none;font-size:14px}
.rs-top button{border:0;border-radius:12px;padding:10px 16px;background:#f2c46d;color:#2a1d03;font-weight:700;cursor:pointer}
.rs-msg{text-align:center;opacity:.75;margin-top:60px}
.rs-sheet{border-radius:24px;padding:28px;background:linear-gradient(160deg,rgba(255,255,255,.08),rgba(255,255,255,.02));border:1px solid rgba(242,196,109,.3);box-shadow:0 30px 80px -30px rgba(124,92,255,.6)}
.rs-sheet header{display:flex;justify-content:space-between;align-items:center}
.rs-brand{display:flex;align-items:center;gap:8px}.rs-brand img{width:34px;height:34px;border-radius:50%}
.rs-brand span{margin-left:6px;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#f2c46d}
.rs-id{font-family:ui-monospace,monospace;font-size:12px;opacity:.6}
.rs-sheet h1{margin:22px 0 4px;font-family:Georgia,serif;font-size:30px}
.rs-sub{margin:0;opacity:.7;font-size:14px}
.rs-main{display:flex;align-items:center;gap:28px;margin:26px 0;flex-wrap:wrap}
.rs-ring{--p:0;width:170px;height:170px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(#f2c46d calc(var(--p)*1%),rgba(255,255,255,.08) 0)}
.rs-ring>div{width:136px;height:136px;border-radius:50%;background:#0c0f30;display:flex;flex-direction:column;align-items:center;justify-content:center}
.rs-ring b{font-size:38px}.rs-ring small{font-size:18px;opacity:.6}.rs-ring span{color:#f2c46d;font-weight:700}
.rs-grade{position:relative;flex:1;min-width:200px;padding:18px 110px 18px 18px;border-radius:18px;background:rgba(124,92,255,.12);border:1px solid rgba(164,139,255,.3)}
.rs-grade span{display:block;font-size:12px;opacity:.7;letter-spacing:2px;text-transform:uppercase}.rs-grade b{font-size:22px}
.rs-grade img{position:absolute;right:6px;bottom:0;width:100px;height:100px;object-fit:contain}
.rs-stats{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}
.rs-stats div{padding:14px 10px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);text-align:center}
.rs-stats span{display:block;font-size:12px;opacity:.65}.rs-stats b{font-size:22px}
.rs-stats .good b{color:#8dffb8}.rs-stats .bad b{color:#ff9e9e}
.rs-acts{display:flex;gap:8px}.rs-top button.ghost{background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.2)}
.rs-sheet h2{margin:26px 0 12px;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#f2c46d;font-weight:600}
.rs-badges>div{display:flex;flex-wrap:wrap;gap:10px}
.rs-badges span{display:grid;grid-template-columns:auto 1fr;column-gap:10px;align-items:center;padding:10px 14px;border-radius:16px;background:linear-gradient(135deg,rgba(242,196,109,.16),rgba(124,92,255,.14));border:1px solid rgba(242,196,109,.35);animation:rsPop .5s cubic-bezier(.2,1.4,.4,1) both}
.rs-badges i{grid-row:span 2;font-style:normal;font-size:26px}.rs-badges b{font-size:14px}.rs-badges small{font-size:11px;opacity:.7}
.rs-bars{display:flex;align-items:flex-end;gap:12px;height:150px;padding:10px 4px 0;border-bottom:1px solid rgba(255,255,255,.15)}
.rs-bars>div{flex:1;max-width:60px;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px}
.rs-bars i{width:100%;border-radius:8px 8px 0 0;background:rgba(164,139,255,.45);transform-origin:bottom;animation:rsGrow .7s cubic-bezier(.2,.8,.2,1) both}
.rs-bars .cur i{background:linear-gradient(180deg,#f2c46d,#c98f2a);box-shadow:0 0 18px rgba(242,196,109,.5)}
.rs-bars em{font-style:normal;font-size:11px;opacity:.8}.rs-bars small{font-size:10px;opacity:.6;margin-bottom:-18px}
.rs-chart{padding-bottom:16px}
.rs-shared{text-align:center;color:#8dffb8;font-size:13px}
@keyframes rsPop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}
@keyframes rsGrow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
.rs-sheet footer{margin-top:22px;font-size:11px;opacity:.5;text-align:center}
@media(max-width:620px){.rs-stats{grid-template-columns:repeat(2,1fr)}.rs-sheet{padding:20px}}
@media print{.no-print,.astra-dock,canvas{display:none!important}.rs-page{background:#fff;color:#111;padding:0}.rs-sheet{border-color:#ccc;box-shadow:none;background:#fff}.rs-ring>div{background:#fff}.rs-stats div,.rs-grade,.rs-badges span{background:#f6f6f6;border-color:#ddd}.rs-sheet h2{color:#8a5a00}.rs-bars i{background:#c9c0f0}.rs-bars .cur i{background:#d9a441;box-shadow:none}.rs-stats .good b{color:#0a7a3b}.rs-stats .bad b{color:#b42318}}
`;
