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
          <span style={{ display: "flex", gap: 10, alignItems: "center" }}><Link href="/about" className="bx-pill">About us</Link>
          <Link href={signedIn ? "/dashboard" : "/auth"} className="bx-pill">{signedIn ? "My dashboard" : "Sign in"}</Link></span>
        </div>

        <div className="bx-hero">
          <p className="bx-eyebrow bx-fade">Your cosmic study companion</p>
          <ParticleText text="StudAstra" palette={TITLE_COLORS} mode="galaxy" height={170} />
          <div className="lp-cta bx-fade bx-d1">
            <img src="/astra/talk.webp" alt="Cosmo, your study buddy" />
            <div>
              <p>Free tests, lessons and <b>Cosmo</b>, your AI tutor who explains every doubt.</p>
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

        <section className="lp-join bx-fade">
          <h2>Join the StudAstra family</h2>
          <p>Daily updates, free materials and class alerts. Stay connected.</p>
          <div className="lp-soc">
            {SOCIALS.map((s) => (
              <a key={s.name} href={s.href} target={s.href.startsWith("mailto:") ? undefined : "_blank"} rel="noopener noreferrer" className="lp-soc-card" style={{ ["--c" as string]: s.color }}>
                <span className="lp-soc-ic">{s.icon}</span>
                <span className="lp-soc-tx"><b>{s.name}</b><small>{s.sub}</small></span>
              </a>
            ))}
          </div>
        </section>

        <footer className="lp-foot">
          <div className="lp-foot-ic">
            {SOCIALS.map((s) => (
              <a key={s.name} href={s.href} target={s.href.startsWith("mailto:") ? undefined : "_blank"} rel="noopener noreferrer" aria-label={s.name} title={s.name} style={{ ["--c" as string]: s.color }}>{s.icon}</a>
            ))}
          </div>
          <p><Link href="/about">About us</Link> · Contact us: <a href="mailto:studastra00@gmail.com">studastra00@gmail.com</a></p>
          <p className="lp-copy">© {new Date().getFullYear()} StudAstra · Your cosmic study companion</p>
        </footer>
      </div>
    </main>
  );
}

const WA_ICON = (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.89 9.88m8.41-18.3A11.81 11.81 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.16-3.48-8.41"/></svg>
);
const TG_ICON = (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M11.94 0A12 12 0 1 0 24 12 12 12 0 0 0 11.94 0Zm5.88 8.18-1.97 9.28c-.15.66-.54.82-1.09.51l-3-2.21-1.45 1.39c-.16.16-.3.3-.61.3l.21-3.05 5.56-5.02c.24-.21-.05-.33-.37-.12L8.22 13.6l-2.96-.92c-.64-.2-.66-.64.14-.95l11.57-4.46c.54-.2 1.01.13.85.91Z"/></svg>
);
const MAIL_ICON = (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>
);
const SOCIALS = [
  { name: "WhatsApp", sub: "Follow our channel", href: "https://whatsapp.com/channel/0029VbD0rnL7YScyLotm2b2U", color: "#25D366", icon: WA_ICON },
  { name: "Telegram", sub: "Join @StudAstra", href: "https://t.me/StudAstra", color: "#29A9EB", icon: TG_ICON },
  { name: "Email us", sub: "studastra00@gmail.com", href: "mailto:studastra00@gmail.com", color: "#f2c46d", icon: MAIL_ICON },
];

const lpCss = `
.lp-join{margin:56px auto 0;max-width:760px;text-align:center}
.lp-join h2{margin:0 0 6px;font-size:26px;color:#fff}
.lp-join>p{margin:0 0 20px;color:rgba(255,255,255,.7)}
.lp-soc{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.lp-soc-card{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:18px;text-decoration:none;color:#fff;background:rgba(255,255,255,.05);border:1px solid color-mix(in srgb,var(--c) 45%,transparent);backdrop-filter:blur(8px);transition:transform .2s,box-shadow .2s,background .2s}
.lp-soc-card:hover{transform:translateY(-3px);background:color-mix(in srgb,var(--c) 14%,transparent);box-shadow:0 12px 30px -12px var(--c)}
.lp-soc-ic{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:50%;background:var(--c);color:#0b0820;box-shadow:0 0 18px -2px var(--c)}
.lp-soc-tx{display:flex;flex-direction:column;text-align:left;min-width:0}
.lp-soc-tx b{font-size:15px}
.lp-soc-tx small{font-size:12px;color:rgba(255,255,255,.65);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lp-foot{margin:48px auto 10px;padding-top:22px;border-top:1px solid rgba(255,255,255,.1);text-align:center;color:rgba(255,255,255,.6);font-size:13px}
.lp-foot-ic{display:flex;justify-content:center;gap:12px;margin-bottom:12px}
.lp-foot-ic a{width:40px;height:40px;display:grid;place-items:center;border-radius:50%;color:var(--c);border:1px solid color-mix(in srgb,var(--c) 50%,transparent);transition:all .2s}
.lp-foot-ic a:hover{background:var(--c);color:#0b0820;transform:translateY(-2px)}
.lp-foot p{margin:4px 0}
.lp-foot p a{color:#f2c46d;text-decoration:none}
.lp-copy{font-size:12px;opacity:.7}
@media(max-width:640px){.lp-soc{grid-template-columns:1fr}}
.lp-cta{display:flex;align-items:center;justify-content:center;gap:18px;margin:6px auto 22px;max-width:620px;padding:14px 22px 14px 14px;border-radius:24px;background:linear-gradient(120deg,rgba(124,92,255,.18),rgba(242,196,109,.08));border:1px solid rgba(164,139,255,.3);backdrop-filter:blur(8px)}
.lp-cta img{width:92px;height:92px;object-fit:contain;flex:none;filter:drop-shadow(0 8px 18px rgba(124,92,255,.5));animation:lpFloat 4s ease-in-out infinite}
.lp-cta p{margin:0 0 10px;font-size:16px;line-height:1.5;color:rgba(255,255,255,.85);text-align:left}
.lp-cta b{color:#f2c46d}
.lp-start{display:inline-flex;align-items:center;gap:6px;padding:11px 22px;border-radius:14px;background:linear-gradient(135deg,#f7d58c,#f2c46d);color:#2a1d03;font-weight:700;text-decoration:none;box-shadow:0 10px 28px -10px rgba(242,196,109,.7);transition:transform .2s}
.lp-start:hover{transform:translateY(-2px)}
@keyframes lpFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@media(max-width:560px){.lp-cta{flex-direction:column;text-align:center;padding:16px}.lp-cta p{text-align:center}}
`;
