"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/client";
import ParticleText from "@/components/ParticleText";
import GalaxySwirl from "@/components/GalaxySwirl";
import { batchCss } from "@/components/batchStyles";
import StarLanding from "@/components/StarLanding";
import { BATCHES, BATCH_GROUPS, boardsFor, findBatch, saveBatch, type BoardId } from "@/lib/batches";

const SOON = ["#ffffff", "#f2c46d", "#b9a6ff"];

function ClassPageInner() {
  const params = useParams<{ group: string; cls: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const batch = BATCHES.find((b) => b.classLevel === params.cls) ?? findBatch("vidya", "11")!;
  const g = BATCH_GROUPS[batch.group];
  const boards = boardsFor(batch.classLevel);
  const [soon, setSoon] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [landing, setLanding] = useState(false);
  const goDashboard = useCallback(() => router.push("/dashboard"), [router]);

  const enter = useCallback(async (board: BoardId) => {
    setBusy(true);
    saveBatch({ batch: batch.id, board });
    const { data } = await createClient().auth.getUser().catch(() => ({ data: { user: null } }));
    if (!data.user) {
      // Login is only asked for when a student enters a batch.
      router.push(`/auth?next=${encodeURIComponent(`/batch/${batch.group}/${batch.classLevel}?board=${board}`)}`);
      return;
    }
    if (batch.live) {
      router.prefetch("/dashboard");
      setLanding(true);
      return;
    }
    setSoon(boards.find((b) => b.id === board)?.name ?? "");
    setBusy(false);
  }, [batch, boards, router]);

  // Coming back from sign-in with a board already chosen: continue straight in.
  useEffect(() => {
    const b = search.get("board") as BoardId | null;
    if (b && ["wb", "cbse", "icse"].includes(b)) void enter(b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="bx-root">
      <style>{batchCss}</style>
      {landing && <StarLanding onDone={goDashboard} />}
      <GalaxySwirl colors={g.palette} arms={batch.classLevel === "9" || batch.classLevel === "10" ? 2 : 4} count={1400} />
      <div className="bx-in">
        <div className="bx-top">
          <Link href={`/batch/${batch.group}`} className="bx-back">← {g.name}</Link>
          <Link href="/" className="bx-logo"><img src="/logo.png" alt="" />StudAstra</Link>
        </div>

        <div className="bx-hero">
          <p className="bx-eyebrow bx-fade">{batch.tagline}</p>
          <ParticleText text={batch.name} palette={g.palette} mode="rise" height={160} density={1.2} />
        </div>

        {soon ? (
          <div className="bx-note bx-fade">
            <ParticleText text="Launching Soon" palette={SOON} mode="bloom" height={80} />
            <p>You&apos;re on the list for <b>{batch.name}</b> · {soon}. Classes, notes and tests for this batch are on their way. We&apos;ll open the doors very soon.</p>
            <Link href="/" className="bx-btn">Back to batches</Link>
          </div>
        ) : (
          <>
            <p className="bx-sub bx-fade bx-d1">Choose your board</p>
            <div className="bx-grid three">
              {boards.map((b, i) => (
                <button key={b.id} type="button" disabled={busy} onClick={() => void enter(b.id)} className={`bx-card bx-board bx-fade bx-d${i + 1}`} style={{ ["--glow" as string]: g.palette[i % g.palette.length] }}>
                  <b>{b.name}</b>
                  <p>{b.full}</p>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export default function ClassPage() {
  return <Suspense fallback={<main className="bx-root" />}><ClassPageInner /></Suspense>;
}
