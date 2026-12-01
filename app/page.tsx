"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import StudyOath from "@/components/StudyOath";
import ParticleText from "@/components/ParticleText";
import GalaxySwirl from "@/components/GalaxySwirl";
import { batchCss } from "@/components/batchStyles";
import { BATCH_GROUPS } from "@/lib/batches";

const TITLE_COLORS = ["#f2c46d", "#ffffff", "#b9a6ff", "#7ee8ff"];
const SWIRL = ["#8b7bff", "#f2c46d", "#7ee8ff", "#ff8fc7", "#ffffff"];

export default function Home() {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setSignedIn(!!data.user)).catch(() => {});
  }, []);

  return (
    <main className="bx-root">
      <style>{batchCss + lpCss}</style>
      <StudyOath />
      <GalaxySwirl colors={SWIRL} />
      <div className="bx-in">
        <div className="bx-top">
          <Link href="/" className="bx-logo"><img src="/logo.png" alt="" />StudAstra</Link>
          <Link href={signedIn ? "/dashboard" : "/auth"} className="bx-pill">{signedIn ? "My dashboard" : "Sign in"}</Link>
        </div>

        <div className="bx-hero">
          <p className="bx-eyebrow bx-fade">Your cosmic study companion</p>
          <ParticleText text="StudAstra" palette={TITLE_COLORS} mode="galaxy" height={170} />
          <div className="lp-cta bx-fade bx-d1">
            <img src="/astra/talk.webp" alt="Astra, your study buddy" />
            <div>
              <p>Free tests, lessons and <b>Astra</b>, your AI tutor who explains every doubt.</p>
              <Link href={signedIn ? "/dashboard" : "/auth"} className="lp-start">{signedIn ? "Continue studying" : "Start free"} →</Link>
            </div>
          </div>
          <p className="bx-sub bx-fade bx-d1">Choose your batch to begin</p>
        </div>

        <div className="bx-grid">
          {(Object.keys(BATCH_GROUPS) as Array<keyof typeof BATCH_GROUPS>).map((id, i) => {
            const g = BATCH_GROUPS[id];
            return (
              <Link key={id} href={`/batch/${id}`} className={`bx-card bx-fade bx-d${i + 2}`} style={{ ["--glow" as string]: g.palette[0] }}>
                <ParticleText text={g.name.replace(" Batch", "")} palette={g.palette} mode={id === "vidya" ? "bloom" : "galaxy"} height={120} />
                <h3>Batch</h3>
                <p>{g.tagline}</p>
              </Link>
            );
          })}
        </div>
      </div>
    </main>
  );
}

const lpCss = `
.lp-cta{display:flex;align-items:center;justify-content:center;gap:18px;margin:6px auto 22px;max-width:620px;padding:14px 22px 14px 14px;border-radius:24px;background:linear-gradient(120deg,rgba(124,92,255,.18),rgba(242,196,109,.08));border:1px solid rgba(164,139,255,.3);backdrop-filter:blur(8px)}
.lp-cta img{width:92px;height:92px;object-fit:contain;flex:none;filter:drop-shadow(0 8px 18px rgba(124,92,255,.5));animation:lpFloat 4s ease-in-out infinite}
.lp-cta p{margin:0 0 10px;font-size:16px;line-height:1.5;color:rgba(255,255,255,.85);text-align:left}
.lp-cta b{color:#f2c46d}
.lp-start{display:inline-flex;align-items:center;gap:6px;padding:11px 22px;border-radius:14px;background:linear-gradient(135deg,#f7d58c,#f2c46d);color:#2a1d03;font-weight:700;text-decoration:none;box-shadow:0 10px 28px -10px rgba(242,196,109,.7);transition:transform .2s}
.lp-start:hover{transform:translateY(-2px)}
@keyframes lpFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@media(max-width:560px){.lp-cta{flex-direction:column;text-align:center;padding:16px}.lp-cta p{text-align:center}}
`;
