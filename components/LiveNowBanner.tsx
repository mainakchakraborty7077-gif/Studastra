"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { LOBBY, readLobby, type LiveInfo } from "@/lib/liveClass";

/** Shows "Live now" on the dashboard while an educator is teaching; disappears when the class ends. */
export default function LiveNowBanner() {
  const [live, setLive] = useState<LiveInfo[]>([]);

  useEffect(() => {
    let s: ReturnType<typeof createClient>;
    try { s = createClient(); } catch { return; }
    const ch = s.channel(LOBBY);
    ch.on("presence", { event: "sync" }, () => setLive(readLobby(ch.presenceState()))).subscribe();
    return () => { void s.removeChannel(ch); };
  }, []);

  if (live.length === 0) return null;
  return (
    <div className="lnb-list">
      <style>{css}</style>
      {live.map((c) => (
        <Link key={c.room} href={`/dashboard/live?room=${encodeURIComponent(c.room)}`} className="lnb">
          <span className="lnb-dot" aria-hidden />
          <span className="lnb-text"><b>🔴 Live now: {c.title}</b><small>by {c.educator}</small></span>
          <span className="lnb-go">Join class →</span>
        </Link>
      ))}
    </div>
  );
}

const css = `
.lnb-list{display:flex;flex-direction:column;gap:10px;margin-bottom:18px}
.lnb{position:relative;display:flex;align-items:center;gap:14px;padding:16px 20px;border-radius:20px;text-decoration:none;color:#fff;background:linear-gradient(100deg,rgba(244,63,94,.25),rgba(124,92,255,.18) 60%,rgba(255,255,255,.03));border:1px solid rgba(244,63,94,.5);box-shadow:0 14px 40px -18px rgba(244,63,94,.7);animation:lnbIn .5s cubic-bezier(.2,.8,.2,1) both}
.lnb:hover{border-color:#fb7185;transform:translateY(-2px);transition:transform .2s}
.lnb-dot{width:12px;height:12px;flex-shrink:0;border-radius:50%;background:#f43f5e;box-shadow:0 0 0 0 rgba(244,63,94,.7);animation:lnbPulse 1.6s infinite}
.lnb-text{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.lnb-text b{font-size:17px;font-family:"Space Grotesk",sans-serif;overflow:hidden;text-overflow:ellipsis}
.lnb-text small{font-size:13px;color:rgba(244,241,255,.7)}
.lnb-go{flex-shrink:0;padding:10px 18px;border-radius:12px;background:linear-gradient(135deg,#f7d58c,#f2c46d);color:#2a1d03;font-weight:700;font-size:15px}
@keyframes lnbPulse{0%{box-shadow:0 0 0 0 rgba(244,63,94,.7)}70%{box-shadow:0 0 0 10px rgba(244,63,94,0)}100%{box-shadow:0 0 0 0 rgba(244,63,94,0)}}
@keyframes lnbIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
@media(max-width:560px){.lnb{flex-wrap:wrap}.lnb-go{width:100%;text-align:center;box-sizing:border-box}}
`;
