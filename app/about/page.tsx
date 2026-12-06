import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "About us · StudAstra" };

const FOUNDERS = [
  { name: "Rupam Paik", role: "Founder & CEO", initials: "RP", photo: "", color: "#f2c46d" },
  { name: "Mainak Chakraborty", role: "Co-founder & COO", initials: "MC", photo: "", color: "#7ee8ff" },
];

const DREAM = [
  { icon: "🧭", title: "Guide every student", text: "Show students the right path with free tests, lessons and an AI tutor that explains every doubt." },
  { icon: "🎓", title: "Free education for students in need", text: "As StudAstra grows, no child should ever stop studying because of money. Students from poor families will learn here completely free." },
  { icon: "💻", title: "Build software", text: "Create our own learning software and tools made for Indian students." },
  { icon: "🔬", title: "A research center", text: "Open a research center where young minds can explore science for real." },
  { icon: "🏫", title: "School and university", text: "One day, build our own school and university." },
];

export default function About() {
  return (
    <main className="ab-root">
      <style>{css}</style>
      <div className="ab-in">
        <div className="ab-top">
          <Link href="/" className="ab-logo"><img src="/logo.png" alt="" />StudAstra</Link>
          <Link href="/" className="ab-pill">← Home</Link>
        </div>

        <header className="ab-hero">
          <p className="ab-eye">About us</p>
          <h1>Two students with one dream</h1>
          <p className="ab-lead">We are not a big company. We are two students, just like you.</p>
        </header>

        <section className="ab-story">
          <p>
            We know the feeling of sitting with a book late at night, stuck on one question, with no one to ask.
            We know how it feels when a good coaching class costs more than a family can give, and a bright student
            quietly decides that big dreams are not for them.
          </p>
          <p>
            That should never be the reason a dream dies. So in 2026, with nothing but a laptop, late nights and a lot of hope,
            we started building StudAstra. Free tests. Real PYQs. Live classes. And Cosmo, a tutor who never gets tired of your doubts,
            never laughs at your question, and is there for you at 2 AM when the whole world is asleep.
          </p>
          <p>
            Every line of StudAstra is written for that one student in a small town who believes in themselves a little less than they should.
            If that is you, we want you to know: <b>you are not alone. We are walking this road with you.</b>
          </p>
          <p className="ab-sign">With love, Rupam and Mainak</p>
        </section>

        <section className="ab-team">
          <div className="ab-names">
            {FOUNDERS.map((f) => (
              <div key={f.name} className="ab-card" style={{ ["--c" as string]: f.color }}>
                <h3>{f.name}</h3>
                <p>{f.role}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="ab-dream">
          <h2>Our dream</h2>
          <p className="ab-dsub">One step at a time, for as long as it takes.</p>
          <div className="ab-steps">
            {DREAM.map((d, i) => (
              <div key={d.title} className="ab-step">
                <span className="ab-num">{i + 1}</span>
                <span className="ab-ic">{d.icon}</span>
                <div><b>{d.title}</b><p>{d.text}</p></div>
              </div>
            ))}
          </div>
        </section>

        <footer className="ab-foot">
          Contact us: <a href="mailto:studastra00@gmail.com">studastra00@gmail.com</a> ·{" "}
          <a href="https://whatsapp.com/channel/0029VbD0rnL7YScyLotm2b2U" target="_blank" rel="noopener noreferrer">WhatsApp</a> ·{" "}
          <a href="https://t.me/StudAstra" target="_blank" rel="noopener noreferrer">Telegram</a>
        </footer>
      </div>
    </main>
  );
}

const css = `
.ab-root{min-height:100vh;background:radial-gradient(ellipse at top,#1d1450 0%,#0b0820 55%,#05040f 100%);color:#fff;font-family:inherit}
.ab-in{max-width:960px;margin:0 auto;padding:22px 20px 40px}
.ab-top{display:flex;justify-content:space-between;align-items:center}
.ab-logo{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:700;font-size:18px}
.ab-logo img{width:34px;height:34px;border-radius:50%}
.ab-pill{padding:8px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.2);color:#fff;text-decoration:none;font-size:14px}
.ab-hero{text-align:center;margin:48px auto 36px;max-width:720px}
.ab-eye{color:#f2c46d;letter-spacing:.2em;text-transform:uppercase;font-size:12px;margin:0 0 8px}
.ab-hero h1{font-size:40px;margin:0 0 14px;background:linear-gradient(90deg,#f2c46d,#fff,#b9a6ff);-webkit-background-clip:text;background-clip:text;color:transparent}
.ab-lead{color:rgba(255,255,255,.8);line-height:1.7;font-size:16px;margin:0}
.ab-story{max-width:720px;margin:0 auto 44px;padding:26px 28px;border-radius:24px;background:rgba(255,255,255,.04);border:1px solid rgba(242,196,109,.25)}
.ab-story p{color:rgba(255,255,255,.85);line-height:1.85;font-size:16.5px;margin:0 0 16px}
.ab-story b{color:#f2c46d}
.ab-sign{text-align:right;font-style:italic;color:#f2c46d !important;margin:0 !important}
.ab-team{max-width:640px;margin:0 auto 52px}
.ab-photo{position:relative;border-radius:28px;overflow:hidden;border:2px solid rgba(242,196,109,.45);box-shadow:0 30px 80px -30px rgba(124,92,255,.8);user-select:none;-webkit-user-select:none}
.ab-photo img{display:block;width:100%;height:auto;pointer-events:none;-webkit-user-drag:none;-webkit-touch-callout:none}
.ab-shield{position:absolute;inset:0}
.ab-names{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px}
.ab-card{text-align:center;padding:16px 12px;border-radius:24px;background:rgba(255,255,255,.05);border:1px solid color-mix(in srgb,var(--c) 40%,transparent);box-shadow:0 20px 50px -30px var(--c)}
.ab-ph{width:150px;height:150px;margin:0 auto 14px;border-radius:50%;overflow:hidden;display:grid;place-items:center;border:3px solid var(--c);box-shadow:0 0 30px -6px var(--c);background:linear-gradient(135deg,#2a1f6b,#120c33)}
.ab-ph img{width:100%;height:100%;object-fit:cover}
.ab-ph span{font-size:46px;font-weight:800;color:var(--c)}
.ab-card h3{margin:0 0 4px;font-size:20px}
.ab-card p{margin:0;color:var(--c);font-weight:600}
.ab-dream h2{text-align:center;font-size:28px;margin:0 0 20px}
.ab-dsub{text-align:center;color:rgba(255,255,255,.65);margin:-12px 0 20px}
.ab-steps{display:grid;gap:12px}
.ab-step{display:flex;align-items:center;gap:14px;padding:14px 18px;border-radius:18px;background:rgba(255,255,255,.04);border:1px solid rgba(164,139,255,.25)}
.ab-num{width:28px;height:28px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f2c46d;color:#2a1d03;font-weight:800;font-size:14px}
.ab-ic{font-size:26px;flex:none}
.ab-step b{font-size:16px}
.ab-step p{margin:3px 0 0;color:rgba(255,255,255,.72);font-size:14px;line-height:1.5}
.ab-foot{margin-top:44px;text-align:center;color:rgba(255,255,255,.6);font-size:14px}
.ab-foot a{color:#f2c46d;text-decoration:none}
@media(max-width:600px){.ab-hero h1{font-size:30px}.ab-story{max-width:720px;margin:0 auto 44px;padding:26px 28px;border-radius:24px;background:rgba(255,255,255,.04);border:1px solid rgba(242,196,109,.25)}
.ab-story p{color:rgba(255,255,255,.85);line-height:1.85;font-size:16.5px;margin:0 0 16px}
.ab-story b{color:#f2c46d}
.ab-sign{text-align:right;font-style:italic;color:#f2c46d !important;margin:0 !important}
.ab-team{grid-template-columns:1fr}}
`;
