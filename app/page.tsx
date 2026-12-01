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
      <style>{batchCss}</style>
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
