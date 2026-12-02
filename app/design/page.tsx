import Link from "next/link";
import TwinkleStars from "@/components/TwinkleStars";

export const metadata = { title: "StudAstra design guide" };

/** One page that shows how every StudAstra screen should look, so the whole team builds in the same style. */
const COLORS = [
  { name: "Night sky", v: "#080a1c", use: "Page background, always" },
  { name: "Cosmo gold", v: "#f2c46d", use: "THE main action on a screen (one per screen)" },
  { name: "Cosmic violet", v: "#7c5cff", use: "Highlights, glows, progress" },
  { name: "Lilac", v: "#b9a6ff", use: "Secondary accents, links" },
  { name: "Star cyan", v: "#5fe3f0", use: "Small details only (icons, tiny tags)" },
  { name: "Starlight", v: "#f4f1ff", use: "Text" },
];
const RULES = [
  ["One screen, one job", "Every page has ONE big gold button. Everything else is quieter."],
  ["Give it space", "24px inside cards, 20px between cards. When in doubt, add more space, not more things."],
  ["Three text sizes", "Heading (Space Grotesk 28-40px), body (DM Sans 15-16px), label (12-13px). Nothing else."],
  ["Same card everywhere", "22px round corners, soft glass background, thin border, gold glow on hover."],
  ["Gentle motion", "Cards fade up when a page opens and lift 3-5px on hover. Stars twinkle slowly. Never flashy."],
  ["Phone first", "Check every new screen at phone size before the computer. Big tap targets, one column."],
  ["Emoji with care", "One emoji in a heading at most. Cosmo's face says the feeling better."],
];

export default function DesignGuide() {
  return (
    <main className="dg">
      <style>{css}</style>
      <TwinkleStars />
      <div className="dg-in">
        <Link href="/" className="dg-back">← StudAstra</Link>
        <header className="dg-head">
          <img src="/astra/cheer.webp" alt="" />
          <div><p className="dg-eye">Design guide</p><h1>How StudAstra looks</h1><p className="dg-lead">Follow this page and every new screen will feel like part of the same galaxy.</p></div>
        </header>

        <h2>Colours</h2>
        <div className="dg-colors">
          {COLORS.map((c) => <div key={c.name} className="dg-card"><i style={{ background: c.v }} /><b>{c.name}</b><code>{c.v}</code><small>{c.use}</small></div>)}
        </div>

        <h2>Text</h2>
        <div className="dg-card dg-type">
          <p className="t1">Heading · Space Grotesk</p>
          <p className="t2">Body text · DM Sans. This is how explanations, notes and questions read.</p>
          <p className="t3">LABEL · SMALL CAPTIONS</p>
        </div>

        <h2>Buttons</h2>
        <div className="dg-card dg-row">
          <span className="dg-btn gold">Start test →</span>
          <span className="dg-btn ghost">Secondary</span>
          <span className="dg-chip">Small chip</span>
        </div>

        <h2>Cards</h2>
        <div className="dg-cards">
          <div className="dg-card dg-demo"><span className="ico">📝</span><b>Take a test</b><small>Hover me: I lift and glow.</small></div>
          <div className="dg-card dg-demo"><span className="ico">🎬</span><b>Watch a lesson</b><small>Same corners, same border.</small></div>
          <div className="dg-card dg-demo"><span className="ico">✨</span><b>Ask Cosmo</b><small>Same spacing everywhere.</small></div>
        </div>

        <h2>Rules</h2>
        <ol className="dg-rules">{RULES.map(([t, d]) => <li key={t} className="dg-card"><b>{t}</b><span>{d}</span></li>)}</ol>

        <h2>Cosmo&apos;s faces</h2>
        <div className="dg-faces">
          {["idle", "think", "talk", "cheer", "wow"].map((f) => <div key={f} className="dg-card"><img src={`/astra/${f}.webp`} alt={f} /><small>{f}</small></div>)}
        </div>
      </div>
    </main>
  );
}

const css = `
.dg{position:relative;min-height:100vh;background:radial-gradient(ellipse at 75% -10%,#2a1f66,transparent 45%),#080a1c;color:#f4f1ff;font-family:"DM Sans",system-ui,sans-serif}
.dg-in{position:relative;z-index:1;max-width:980px;margin:0 auto;padding:28px 20px 80px}
.dg-back{color:rgba(244,241,255,.65);text-decoration:none;font-size:14px}
.dg-head{display:flex;align-items:center;gap:20px;margin:24px 0 10px}
.dg-head img{width:120px;height:120px;object-fit:contain;filter:drop-shadow(0 10px 24px rgba(124,92,255,.5))}
.dg-eye{margin:0;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#f2c46d}
.dg h1{margin:4px 0 6px;font-family:"Space Grotesk",sans-serif;font-size:40px;letter-spacing:-1px}
.dg-lead{margin:0;color:rgba(244,241,255,.7)}
.dg h2{margin:44px 0 16px;font-family:"Space Grotesk",sans-serif;font-size:22px}
.dg-card{padding:24px;border-radius:22px;background:linear-gradient(160deg,rgba(255,255,255,.06),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.09);transition:transform .3s cubic-bezier(.2,.8,.2,1),border-color .3s,box-shadow .3s}
.dg-card:hover{transform:translateY(-3px);border-color:rgba(242,196,109,.35);box-shadow:0 18px 40px -18px rgba(124,92,255,.5)}
.dg-colors{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
.dg-colors .dg-card{display:flex;flex-direction:column;gap:4px}
.dg-colors i{height:64px;border-radius:14px;margin-bottom:10px;border:1px solid rgba(255,255,255,.15)}
.dg-colors code{font-size:12px;opacity:.6}.dg-colors small{font-size:13px;color:rgba(244,241,255,.7)}
.dg-type .t1{margin:0 0 8px;font-family:"Space Grotesk",sans-serif;font-size:32px;font-weight:700}
.dg-type .t2{margin:0 0 8px;font-size:16px;line-height:1.6}
.dg-type .t3{margin:0;font-size:12px;letter-spacing:2px;color:#f2c46d}
.dg-row{display:flex;flex-wrap:wrap;gap:14px;align-items:center}
.dg-btn{padding:12px 22px;border-radius:14px;font-weight:700}
.dg-btn.gold{background:linear-gradient(135deg,#f7d58c,#f2c46d);color:#2a1d03;box-shadow:0 10px 28px -10px rgba(242,196,109,.7)}
.dg-btn.ghost{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06)}
.dg-chip{padding:7px 14px;border-radius:999px;font-size:13px;border:1px solid rgba(242,196,109,.4);background:rgba(242,196,109,.1);color:#ffe2a3}
.dg-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
.dg-demo{display:flex;flex-direction:column;gap:6px}.dg-demo .ico{font-size:28px}.dg-demo b{font-family:"Space Grotesk",sans-serif;font-size:19px}.dg-demo small{color:rgba(244,241,255,.65)}
.dg-rules{list-style:none;padding:0;margin:0;display:grid;gap:14px;counter-reset:r}
.dg-rules li{display:grid;grid-template-columns:44px 1fr;column-gap:14px;counter-increment:r}
.dg-rules li:before{content:counter(r);grid-row:span 2;width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:rgba(242,196,109,.15);color:#f2c46d;font-weight:700}
.dg-rules b{font-size:17px}.dg-rules span{color:rgba(244,241,255,.7);font-size:15px}
.dg-faces{display:grid;grid-template-columns:repeat(5,1fr);gap:14px}
.dg-faces .dg-card{text-align:center;padding:14px}.dg-faces img{width:100%;max-width:110px;aspect-ratio:1;object-fit:contain}.dg-faces small{display:block;opacity:.65}
@media(max-width:700px){.dg-colors,.dg-cards{grid-template-columns:1fr 1fr}.dg-faces{grid-template-columns:repeat(3,1fr)}.dg h1{font-size:30px}.dg-head img{width:80px;height:80px}}
@media(max-width:440px){.dg-colors,.dg-cards{grid-template-columns:1fr}}
`;
