"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import TwinkleStars from "@/components/TwinkleStars";

export const studentCss = `
.sf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px;margin-top:14px}
.sf-card{background:var(--panel,#11152b);border:1px solid var(--line,#ffffff16);border-radius:16px;padding:16px 18px;display:flex;flex-direction:column;gap:8px}
.sf-card h3{margin:0;font-size:18px}
.sf-card p{margin:0}
.sf-day{margin:26px 0 4px;font-size:15px;letter-spacing:.4px;text-transform:uppercase;color:var(--muted,#a5a9c7)}
.sf-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:18px 0}
.sf-stat{background:var(--panel,#11152b);border:1px solid var(--line,#ffffff16);border-radius:14px;padding:14px 16px}
.sf-stat b{display:block;font-size:24px;margin-top:4px}
.sf-stat span{color:var(--muted,#a5a9c7);font-size:13px}
.sf-done{color:var(--green,#91e8c0);font-weight:600}
.sf-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.sf-select{background:var(--panel2,#171b35);color:var(--text,#f5f5ff);border:1px solid var(--line,#ffffff16);border-radius:10px;padding:8px 12px;font:inherit}
.sf-tabs{display:flex;gap:8px;flex-wrap:wrap}
.sf-tab{background:transparent;color:inherit;border:1px solid var(--line,#ffffff26);border-radius:999px;padding:7px 14px;font:inherit;cursor:pointer}
.sf-tab.on{background:#9c83ff33;border-color:var(--purple,#9c83ff)}
.sf-opt{padding:8px 12px;border-radius:10px;border:1px solid var(--line,#ffffff16);margin-top:6px}
.sf-opt.ok{border-color:#91e8c0;background:#91e8c01f}
.sf-img{max-width:100%;max-height:360px;border-radius:10px;background:#fff;align-self:flex-start}
.sf-table-wrap{overflow-x:auto;background:var(--panel,#11152b);border:1px solid var(--line,#ffffff16);border-radius:14px}
.sf-table{width:100%;border-collapse:collapse;font-size:14px;min-width:560px}
.sf-table th,.sf-table td{padding:10px 14px;text-align:left;border-bottom:1px solid var(--line,#ffffff16)}
.sf-table th{color:var(--muted,#a5a9c7);font-size:12px;text-transform:uppercase;letter-spacing:.5px}
.sf-table tr:last-child td{border-bottom:0}
.sf-link{color:#f2c46d;text-decoration:none;font-weight:600}
`;

export default function StudentFrame({ pill, title, subtitle, children }: { pill: ReactNode; title: string; subtitle?: string; children: ReactNode }) {
  return <><TwinkleStars /><main className="wrap" style={{ paddingTop: 24, paddingBottom: 60, position: "relative", zIndex: 1 }}>
    <style>{studentCss}</style>
    <header className="nav" style={{ height: 64 }}><Link className="brand" href="/dashboard"><img className="logo logo-img" src="/logo.png" alt="StudAstra" /> StudAstra</Link><Link className="btn small" href="/dashboard"><ArrowLeft size={14}/> Dashboard</Link></header>
    <section><span className="pill">{pill}</span><h1 style={{ fontSize: 38, marginBottom: 4 }}>{title}</h1>{subtitle && <p className="muted">{subtitle}</p>}
      {children}
    </section>
  </main></>;
}
