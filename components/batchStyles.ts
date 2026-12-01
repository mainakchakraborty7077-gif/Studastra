export const batchCss = `
.bx-root{position:relative;min-height:100vh;overflow-x:hidden;color:#f4efe4;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:radial-gradient(ellipse at 50% 0%,#1d1650 0%,#0a0d2c 55%,#04050f 100%)}
.bx-in{position:relative;z-index:1;max-width:1040px;margin:0 auto;padding:28px 20px 60px;display:flex;flex-direction:column;align-items:center}
.bx-top{width:100%;display:flex;justify-content:space-between;align-items:center;gap:12px}
.bx-logo{display:flex;align-items:center;gap:10px;color:#f4efe4;text-decoration:none;font-weight:700;letter-spacing:.3px}
.bx-logo img{width:36px;height:36px;border-radius:50%}
.bx-pill{color:rgba(255,255,255,.85);text-decoration:none;font-size:14px;padding:8px 16px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.05);backdrop-filter:blur(6px)}
.bx-pill:hover{border-color:rgba(242,196,109,.6)}
.bx-hero{width:100%;margin-top:26px}
.bx-sub{margin:4px 0 0;text-align:center;color:rgba(255,255,255,.7);font-size:15px;letter-spacing:.4px}
.bx-eyebrow{margin:0;text-align:center;font-size:12px;letter-spacing:4px;text-transform:uppercase;color:rgba(242,196,109,.9)}
.bx-grid{width:100%;display:grid;grid-template-columns:1fr 1fr;gap:22px;margin-top:34px}
.bx-grid.three{grid-template-columns:repeat(3,1fr)}
@media(max-width:760px){.bx-grid,.bx-grid.three{grid-template-columns:1fr}}
.bx-card{position:relative;display:block;text-align:center;text-decoration:none;color:inherit;border-radius:26px;padding:18px 16px 22px;cursor:pointer;border:1px solid rgba(255,255,255,.12);background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.015));backdrop-filter:blur(10px);overflow:hidden;transition:transform .35s cubic-bezier(.2,.8,.2,1),border-color .35s,box-shadow .35s;font:inherit;width:100%}
.bx-card::before{content:"";position:absolute;inset:-40%;background:conic-gradient(from 0deg,transparent 0 70%,var(--glow,#f2c46d) 80%,transparent 90%);animation:bxspin 6s linear infinite;opacity:.35;z-index:-1}
.bx-card::after{content:"";position:absolute;inset:1px;border-radius:25px;background:linear-gradient(160deg,rgba(14,16,48,.92),rgba(6,7,22,.95));z-index:-1}
.bx-card:hover,.bx-card:focus-visible{transform:translateY(-6px) scale(1.015);border-color:var(--glow,#f2c46d);box-shadow:0 20px 60px -18px var(--glow,#f2c46d);outline:none}
.bx-card h3{margin:6px 0 0;font-family:Georgia,serif;font-size:15px;font-weight:500;color:rgba(255,255,255,.75);letter-spacing:2px;text-transform:uppercase}
.bx-card p{margin:6px 0 0;font-size:13px;color:rgba(255,255,255,.6)}
.bx-chip{display:inline-block;margin-top:12px;font-size:12px;padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15)}
.bx-chip.live{background:rgba(110,255,170,.12);border-color:rgba(110,255,170,.45);color:#b6ffd4}
.bx-board{padding:26px 18px}
.bx-board b{display:block;font-family:Georgia,serif;font-size:30px;letter-spacing:1px;background:linear-gradient(90deg,var(--glow),#fff,var(--glow));-webkit-background-clip:text;background-clip:text;color:transparent;background-size:200% 100%;animation:bxshine 4s linear infinite}
.bx-note{margin-top:30px;max-width:560px;text-align:center;padding:22px;border-radius:22px;border:1px solid rgba(242,196,109,.3);background:rgba(242,196,109,.08);line-height:1.55}
.bx-note button,.bx-btn{margin-top:14px;border:0;border-radius:12px;padding:12px 20px;background:#f2c46d;color:#2a1d03;font-weight:700;font-size:15px;cursor:pointer;text-decoration:none;display:inline-block}
.bx-back{color:rgba(255,255,255,.7);text-decoration:none;font-size:14px}
.bx-fade{animation:bxfade .9s ease both}
.bx-d1{animation-delay:.35s}.bx-d2{animation-delay:.6s}.bx-d3{animation-delay:.85s}
@keyframes bxspin{to{transform:rotate(360deg)}}
@keyframes bxshine{to{background-position:-200% 0}}
@keyframes bxfade{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion: reduce){.bx-card::before,.bx-board b{animation:none}.bx-fade{animation:none}}
`;
