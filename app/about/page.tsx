import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "About us · StudAstra" };

const FOUNDERS = [
  { name: "Rupam Paik", role: "Founder & CEO", initials: "RP", photo: "", color: "#f2c46d" },
  { name: "Mainak Chakraborty", role: "Co-founder & COO", initials: "MC", photo: "", color: "#7ee8ff" },
];

const DREAM = [
  { icon: "🧭", title: "Guide every student", text: "Show students the right path with free tests, lessons and an AI tutor that explains every doubt." },
  { icon: "🎓", title: "Free education for all", text: "As StudAstra grows, give completely free education to students from poor families." },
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
          <p className="ab-lead">
            StudAstra was started in 2026 by two students, Rupam and Mainak. We know how hard it is to study for big exams without the right guidance,
            so we built the place we wished we had: free tests, PYQs, live classes and Cosmo, an AI tutor that never gets tired of your doubts.
          </p>
        </header>

        <section className="ab-team">
          {FOUNDERS.map((f) => (
            <div key={f.name} className="ab-card" style={{ ["--c" as string]: f.color }}>
              <div className="ab-ph">{f.photo ? <img src={f.photo} alt={f.name} /> : <span>{f.initials}</span>}</div>
              <h3>{f.name}</h3>
              <p>{f.role}</p>
            </div>
          ))}
        </section>

        <section className="ab-dream">
          <h2>Our dream</h2>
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
.ab-team{display:grid;grid-template-columns:repeat(2,minmax(0,280px));justify-content:center;gap:24px;margin-bottom:52px}
.ab-card{text-align:center;padding:24px 18px;border-radius:24px;background:rgba(255,255,255,.05);border:1px solid color-mix(in srgb,var(--c) 40%,transparent);box-shadow:0 20px 50px -30px var(--c)}
.ab-ph{width:150px;height:150px;margin:0 auto 14px;border-radius:50%;overflow:hidden;display:grid;place-items:center;border:3px solid var(--c);box-shadow:0 0 30px -6px var(--c);background:linear-gradient(135deg,#2a1f6b,#120c33)}
.ab-ph img{width:100%;height:100%;object-fit:cover}
.ab-ph span{font-size:46px;font-weight:800;color:var(--c)}
.ab-card h3{margin:0 0 4px;font-size:20px}
.ab-card p{margin:0;color:var(--c);font-weight:600}
.ab-dream h2{text-align:center;font-size:28px;margin:0 0 20px}
.ab-steps{display:grid;gap:12px}
.ab-step{display:flex;align-items:center;gap:14px;padding:14px 18px;border-radius:18px;background:rgba(255,255,255,.04);border:1px solid rgba(164,139,255,.25)}
.ab-num{width:28px;height:28px;flex:none;display:grid;place-items:center;border-radius:50%;background:#f2c46d;color:#2a1d03;font-weight:800;font-size:14px}
.ab-ic{font-size:26px;flex:none}
.ab-step b{font-size:16px}
.ab-step p{margin:3px 0 0;color:rgba(255,255,255,.72);font-size:14px;line-height:1.5}
.ab-foot{margin-top:44px;text-align:center;color:rgba(255,255,255,.6);font-size:14px}
.ab-foot a{color:#f2c46d;text-decoration:none}
@media(max-width:600px){.ab-hero h1{font-size:30px}.ab-team{grid-template-columns:1fr}}
`;
