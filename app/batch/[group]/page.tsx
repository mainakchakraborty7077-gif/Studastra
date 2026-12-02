"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import ParticleText from "@/components/ParticleText";
import GalaxySwirl from "@/components/GalaxySwirl";
import { batchCss } from "@/components/batchStyles";
import { BATCHES, BATCH_GROUPS, type BatchGroupId } from "@/lib/batches";

export default function BatchGroupPage() {
  const params = useParams<{ group: string }>();
  const id = (params.group === "stella" || params.group === "cosmo" ? "stella" : "vidya") as BatchGroupId;
  const g = BATCH_GROUPS[id];
  const batches = BATCHES.filter((b) => b.group === id);

  return (
    <main className="bx-root">
      <style>{batchCss}</style>
      <GalaxySwirl colors={g.palette} arms={id === "vidya" ? 6 : 3} />
      <div className="bx-in">
        <div className="bx-top">
          <Link href="/" className="bx-back">← All batches</Link>
          <Link href="/" className="bx-logo"><img src="/logo.png" alt="" />StudAstra</Link>
        </div>

        <div className="bx-hero">
          <p className="bx-eyebrow bx-fade">{g.tagline}</p>
          <ParticleText text={g.name} palette={g.palette} mode={id === "vidya" ? "bloom" : "galaxy"} height={150} />
          <p className="bx-sub bx-fade bx-d1">Pick your class</p>
        </div>

        <div className="bx-grid">
          {batches.map((b, i) => (
            <Link key={b.id} href={`/batch/${id}/${b.classLevel}`} className={`bx-card bx-fade bx-d${i + 2}`} style={{ ["--glow" as string]: g.palette[i % g.palette.length] }}>
              <ParticleText
                text={b.name.split(" ").join("\n")}
                palette={i === 0 ? g.palette : [...g.palette].reverse()}
                mode={i === 0 ? "rise" : "bloom"}
                height={170}
              />
              <h3>{b.tagline}</h3>
              <span className={`bx-chip ${b.live ? "live" : ""}`}>{b.live ? "Classes running" : "Launching soon"}</span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
