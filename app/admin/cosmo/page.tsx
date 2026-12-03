"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AdminShell from "@/components/AdminShell";
import { createClient } from "@/lib/supabase/client";
import { dayKey, prettyDay } from "@/lib/sections";

type Status = { enabled: boolean; limit: number; used: number } | null;
type Row = { day: string; user_id: string; display_name: string | null; email: string | null; count: number };

export default function AdminCosmoPage() {
  const [status, setStatus] = useState<Status>(null);
  const [statusMsg, setStatusMsg] = useState("Checking Cosmo…");
  const [rows, setRows] = useState<Row[]>([]);
  const [usageMsg, setUsageMsg] = useState("Loading usage…");

  useEffect(() => {
    fetch("/api/ask-ai", { cache: "no-store" }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setStatusMsg(j.error || `Status check failed (${r.status}).`); return; }
      setStatus({ enabled: !!j.enabled, limit: Number(j.limit) || 0, used: Number(j.used) || 0 }); setStatusMsg("");
    }).catch(() => setStatusMsg("Could not reach the Ask Cosmo API."));

    (async () => {
      const { data, error } = await createClient().rpc("ai_usage_admin_overview", { p_days: 14 });
      if (error) {
        setUsageMsg(error.code === "PGRST202" || /could not find the function|does not exist/i.test(error.message)
          ? "Per-student usage needs a one-time database step: run supabase/ai_usage.sql, then supabase/open_sections.sql in the Supabase SQL Editor. Cosmo itself works without it (a per-browser soft limit is used meanwhile)."
          : `Could not load usage: ${error.message}`);
        return;
      }
      setRows((data || []) as Row[]); setUsageMsg("");
    })();
  }, []);

  const today = dayKey(Date.now());
  const summary = useMemo(() => {
    const byDay = new Map<string, number>(); const byUser = new Map<string, { name: string; total: number }>();
    for (const r of rows) {
      byDay.set(r.day, (byDay.get(r.day) || 0) + r.count);
      const u = byUser.get(r.user_id) || { name: r.display_name || r.email || `${r.user_id.slice(0, 8)}…`, total: 0 };
      u.total += r.count; byUser.set(r.user_id, u);
    }
    return {
      today: byDay.get(today) || 0,
      todayStudents: rows.filter((r) => r.day === today && r.count > 0).length,
      total: rows.reduce((s, r) => s + r.count, 0),
      students: byUser.size,
      days: [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])),
      top: [...byUser.values()].sort((a, b) => b.total - a.total).slice(0, 10),
    };
  }, [rows, today]);
  const maxDay = Math.max(1, ...summary.days.map((d) => d[1]));

  return <AdminShell title="Ask Cosmo" subtitle="Cosmo is the AI tutor students use from Ask Cosmo on their dashboard.">
    <section className="ad-card">
      <b>Status</b>
      {statusMsg ? <p className="ad-sub" style={{ marginTop: 8 }}>{statusMsg}</p> : status && <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
        <p style={{ margin: 0, fontSize: 18 }}>{status.enabled ? "🟢 Cosmo is on" : "🔴 Cosmo is off"}</p>
        <p className="ad-sub">{status.enabled ? "The AI key is set on the server." : "The AI key (GEMINI_API_KEY) is not set in Vercel → Project → Settings → Environment Variables. Add it and redeploy to turn Cosmo on."}</p>
        <p className="ad-sub">Daily limit: <b>{status.limit}</b> questions per student (India time). You have used {status.used} today.</p>
      </div>}
      <div style={{ marginTop: 14, display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Link className="ad-btn" href="/dashboard/ask-ai">Try Cosmo →</Link>
      </div>
    </section>

    <section className="ad-card">
      <b>Usage · last 14 days</b>
      {usageMsg ? <p className="ad-msg" style={{ marginTop: 10 }}>{usageMsg}</p> : <>
        <div className="ad-grid" style={{ marginTop: 12 }}>
          <div className="ad-card"><span className="ad-meta">Questions today</span><h2 style={{ margin: "6px 0 0" }}>{summary.today}</h2><span className="ad-meta">{summary.todayStudents} student{summary.todayStudents === 1 ? "" : "s"}</span></div>
          <div className="ad-card"><span className="ad-meta">Questions, 14 days</span><h2 style={{ margin: "6px 0 0" }}>{summary.total}</h2></div>
          <div className="ad-card"><span className="ad-meta">Students using Cosmo</span><h2 style={{ margin: "6px 0 0" }}>{summary.students}</h2></div>
        </div>
        {summary.days.length === 0 ? <p className="ad-sub" style={{ marginTop: 12 }}>No questions asked in the last 14 days.</p> : <>
          <div style={{ marginTop: 16, display: "grid", gap: 6 }}>{summary.days.map(([d, n]) => <div key={d} style={{ display: "grid", gridTemplateColumns: "110px 1fr 40px", gap: 10, alignItems: "center", fontSize: 13 }}>
            <span className="ad-meta">{prettyDay(d)}</span><span style={{ height: 10, borderRadius: 6, background: "#22d3ee", width: `${(n / maxDay) * 100}%`, minWidth: 4 }} /><b>{n}</b></div>)}</div>
          <div className="ad-scroll" style={{ marginTop: 16 }}><table className="ad-table"><thead><tr><th>Student</th><th>Questions (14 days)</th></tr></thead>
            <tbody>{summary.top.map((u, i) => <tr key={i}><td>{u.name}</td><td>{u.total}</td></tr>)}</tbody></table></div>
        </>}
      </>}
    </section>
  </AdminShell>;
}
