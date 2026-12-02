"use client";

import { useEffect } from "react";

/**
 * After a student picks their board: a star falls from the sky, lands on the ground,
 * bursts softly and turns into Cosmo, who says "Let's learn together!". Then onDone().
 */
export default function StarLanding({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(onDone, reduce ? 1200 : 4600);
    return () => window.clearTimeout(t);
  }, [onDone]);

  return (
    <div className="sl-root" role="status" aria-label="Cosmo says: Let's learn together!">
      <style>{css}</style>
      <div className="sl-ground" />
      <div className="sl-fall">
        <span className="sl-trail" />
        <svg className="sl-star" viewBox="0 0 100 100" aria-hidden>
          <defs>
            <radialGradient id="slg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fff" />
              <stop offset="45%" stopColor="#ffe9a8" />
              <stop offset="100%" stopColor="#f2c46d" />
            </radialGradient>
          </defs>
          <path d="M50 0 C55 38 62 45 100 50 C62 55 55 62 50 100 C45 62 38 55 0 50 C38 45 45 38 50 0Z" fill="url(#slg)" />
        </svg>
      </div>
      <div className="sl-burst" aria-hidden>{Array.from({ length: 14 }, (_, k) => <i key={k} style={{ ["--k" as string]: k }} />)}</div>
      <div className="sl-ring" aria-hidden />
      <div className="sl-cosmo">
        <img src="/astra/cheer.webp" alt="Cosmo" />
        <p className="sl-say">Let&apos;s learn together! 🚀</p>
      </div>
    </div>
  );
}

const css = `
.sl-root{position:fixed;inset:0;z-index:2000;overflow:hidden;background:radial-gradient(ellipse at 50% 110%,#3a2470 0%,#140f35 45%,#05040f 100%);animation:slIn .4s ease both}
.sl-ground{position:absolute;left:-10%;right:-10%;bottom:0;height:26%;background:radial-gradient(ellipse at 50% 0%,rgba(164,139,255,.45),rgba(20,15,53,0) 70%);border-top:1px solid rgba(255,210,122,.18)}
.sl-fall{position:absolute;left:50%;top:0;width:0;height:0;animation:slFall 1.5s cubic-bezier(.55,0,.85,.4) .2s both}
.sl-star{position:absolute;left:-26px;top:-26px;width:52px;height:52px;filter:drop-shadow(0 0 18px #ffe9a8) drop-shadow(0 0 40px #f2c46d);animation:slSpin .6s linear infinite}
.sl-trail{position:absolute;left:-3px;bottom:10px;width:6px;height:260px;border-radius:6px;background:linear-gradient(180deg,rgba(255,233,168,0),rgba(255,233,168,.9));filter:blur(2px)}
.sl-burst{position:absolute;left:50%;top:74%;width:0;height:0}
.sl-burst i{position:absolute;left:-4px;top:-4px;width:8px;height:8px;border-radius:50%;background:#ffe9a8;box-shadow:0 0 12px #f2c46d;opacity:0;animation:slSpark 1s ease-out 1.65s both;--a:calc(var(--k) * 25.7deg)}
.sl-burst i:nth-child(3n){background:#ff8fc7;box-shadow:0 0 12px #ff8fc7}.sl-burst i:nth-child(3n+1){background:#a48bff;box-shadow:0 0 12px #a48bff}
.sl-ring{position:absolute;left:50%;top:74%;width:20px;height:6px;margin:-3px 0 0 -10px;border-radius:50%;border:2px solid #ffe9a8;opacity:0;animation:slRing .9s ease-out 1.65s both}
.sl-cosmo{position:absolute;left:50%;top:74%;transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center}
.sl-cosmo img{width:min(220px,46vw);height:auto;transform-origin:50% 100%;opacity:0;filter:drop-shadow(0 10px 30px rgba(164,139,255,.7));animation:slGrow .9s cubic-bezier(.2,1.5,.4,1) 1.75s both}
.sl-say{order:-1;margin:0 0 10px;padding:12px 20px;border-radius:20px 20px 20px 6px;background:#fff;color:#1b1840;font:700 clamp(18px,3.4vw,26px)/1.2 Georgia,serif;box-shadow:0 12px 40px rgba(0,0,0,.45);opacity:0;animation:slPop .5s cubic-bezier(.2,1.5,.4,1) 2.6s both}
@keyframes slIn{from{opacity:0}to{opacity:1}}
@keyframes slFall{0%{transform:translate(-30vw,-10vh);opacity:0}10%{opacity:1}96%{opacity:1}100%{transform:translate(0,74vh);opacity:0}}
@keyframes slSpin{to{transform:rotate(360deg)}}
@keyframes slSpark{0%{opacity:1;transform:rotate(var(--a)) translateX(0)}100%{opacity:0;transform:rotate(var(--a)) translateX(120px) scale(.3)}}
@keyframes slRing{0%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(18,10)}}
@keyframes slGrow{0%{opacity:0;transform:scale(.05)}60%{opacity:1}100%{opacity:1;transform:scale(1)}}
@keyframes slPop{from{opacity:0;transform:translateY(10px) scale(.8)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.sl-fall,.sl-burst,.sl-ring{display:none}.sl-cosmo img,.sl-say{animation-delay:0s!important}}
`;
