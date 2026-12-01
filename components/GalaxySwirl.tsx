"use client";

import { useEffect, useRef } from "react";

/** A slowly turning spiral galaxy drawn with glowing dots, used behind batch pages. */
export default function GalaxySwirl({ colors, arms = 3, count = 1800 }: { colors: string[]; arms?: number; count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1, raf = 0;
    const stars = Array.from({ length: count }, (_, i) => {
      const r = Math.pow(Math.random(), 1.6);
      return {
        r,
        a: (i % arms) * ((Math.PI * 2) / arms) + r * 5.5 + (Math.random() - 0.5) * (0.6 - r * 0.3),
        s: 0.4 + Math.random() * 1.3,
        c: colors[i % colors.length],
        tw: Math.random() * 6.28,
      };
    });
    const bg = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), s: Math.random() * 1.2, tw: Math.random() * 6.28 }));

    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas!.width = w * dpr; canvas!.height = h * dpr;
    }
    size();
    window.addEventListener("resize", size);

    let rot = 0;
    function frame() {
      raf = requestAnimationFrame(frame);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, w, h);
      for (const b of bg) {
        b.tw += 0.02;
        ctx!.globalAlpha = 0.25 + Math.abs(Math.sin(b.tw)) * 0.5;
        ctx!.fillStyle = "#fff";
        ctx!.fillRect(b.x * w, b.y * h, b.s, b.s);
      }
      ctx!.globalCompositeOperation = "lighter";
      const cx = w / 2, cy = h * 0.5, R = Math.max(w, h) * 0.55;
      if (!reduce) rot += 0.0016;
      for (const s of stars) {
        const ang = s.a + rot * (1.4 - s.r);
        const x = cx + Math.cos(ang) * s.r * R;
        const y = cy + Math.sin(ang) * s.r * R * 0.42;
        s.tw += 0.04;
        ctx!.globalAlpha = (0.35 + Math.sin(s.tw) * 0.25) * (1 - s.r * 0.6);
        ctx!.fillStyle = s.c;
        ctx!.beginPath();
        ctx!.arc(x, y, s.s, 0, 6.28);
        ctx!.fill();
      }
      const g = ctx!.createRadialGradient(cx, cy, 0, cx, cy, R * 0.18);
      g.addColorStop(0, "rgba(255,255,255,0.35)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx!.globalAlpha = 1;
      ctx!.fillStyle = g;
      ctx!.fillRect(0, 0, w, h);
      ctx!.globalCompositeOperation = "source-over";
    }
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); };
  }, [colors, arms, count]);

  return <canvas ref={ref} aria-hidden="true" style={{ position: "fixed", inset: 0, width: "100%", height: "100%", zIndex: 0, pointerEvents: "none" }} />;
}
