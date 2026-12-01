"use client";

import { useEffect, useRef } from "react";

/**
 * Glowing particle text. Thousands of tiny stars fly in and form the words,
 * inspired by "build a galaxy in Python" reels, then keep twinkling and
 * scatter gently away from the pointer.
 *
 *  mode="galaxy"  stars spiral in from a rotating galaxy
 *  mode="bloom"   stars burst from a mandala flower and fold into letters
 *  mode="rise"    stars rise from the ground like a growing flower stem
 */
export type ParticleMode = "galaxy" | "bloom" | "rise";

type P = {
  tx: number; ty: number; // target
  sx: number; sy: number; // start
  x: number; y: number;
  vx: number; vy: number;
  c: string; r: number; tw: number; delay: number;
  ang0: number; rad0: number;
};

export default function ParticleText({
  text,
  palette,
  mode = "galaxy",
  height = 120,
  font = "800 100px Georgia, 'Times New Roman', serif",
  density = 1,
  className,
  ariaLabel,
}: {
  text: string;
  palette: string[];
  mode?: ParticleMode;
  height?: number;
  font?: string;
  density?: number;
  className?: string;
  ariaLabel?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let particles: P[] = [];
    let w = 0, h = 0, dpr = 1;
    let start = 0;
    let visible = true;
    const mouse = { x: -9999, y: -9999 };
    const DURATION = 2400;

    function build() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = wrap!.clientWidth;
      h = height;
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      canvas!.style.width = w + "px";
      canvas!.style.height = h + "px";

      // Draw the words off-screen and sample their pixels.
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.round(w));
      off.height = Math.max(1, Math.round(h));
      const o = off.getContext("2d")!;
      const lines = text.split("\n");
      let size = parseInt(font.match(/(\d+)px/)?.[1] ?? "100", 10);
      const setFont = () => { o.font = font.replace(/\d+px/, size + "px"); };
      setFont();
      const maxW = w * 0.92;
      const maxH = (h * 0.86) / lines.length;
      while (size > 10 && (Math.max(...lines.map((l) => o.measureText(l).width)) > maxW || size > maxH)) {
        size -= 2;
        setFont();
      }
      o.fillStyle = "#fff";
      o.textAlign = "center";
      o.textBaseline = "middle";
      lines.forEach((l, i) => o.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.05));
      const data = o.getImageData(0, 0, off.width, off.height).data;

      const gap = Math.max(2, Math.round((size / 34) / Math.sqrt(density)));
      const targets: { x: number; y: number }[] = [];
      for (let y = 0; y < off.height; y += gap) {
        for (let x = 0; x < off.width; x += gap) {
          if (data[(y * off.width + x) * 4 + 3] > 140) targets.push({ x: x + (Math.random() - 0.5) * gap * 0.6, y: y + (Math.random() - 0.5) * gap * 0.6 });
        }
      }
      const cap = Math.round(2600 * density);
      while (targets.length > cap) targets.splice(Math.floor(Math.random() * targets.length), 1);

      const cx = w / 2, cy = h / 2;
      const R = Math.max(w, h) * 0.6;
      particles = targets.map((t, i) => {
        let sx = cx, sy = cy, ang0 = 0, rad0 = 0;
        if (mode === "galaxy") {
          const arm = (i % 3) * ((Math.PI * 2) / 3);
          rad0 = Math.pow(Math.random(), 0.7) * R;
          ang0 = arm + rad0 * 0.018 + (Math.random() - 0.5) * 0.5;
          sx = cx + Math.cos(ang0) * rad0;
          sy = cy + Math.sin(ang0) * rad0 * 0.55;
        } else if (mode === "bloom") {
          const th = Math.random() * Math.PI * 2;
          const petals = 8;
          const rr = R * 0.55 * Math.abs(Math.cos((petals / 2) * th)) * (0.4 + Math.random() * 0.6);
          ang0 = th; rad0 = rr;
          sx = cx + Math.cos(th) * rr;
          sy = cy + Math.sin(th) * rr;
        } else {
          sx = cx + (Math.random() - 0.5) * w * 0.08;
          sy = h + 20 + Math.random() * 60;
        }
        return {
          tx: t.x, ty: t.y, sx, sy, x: sx, y: sy, vx: 0, vy: 0,
          c: palette[i % palette.length],
          r: 0.6 + Math.random() * 1.1,
          tw: Math.random() * Math.PI * 2,
          delay: mode === "rise" ? (1 - t.y / h) * 0.35 + Math.random() * 0.15 : Math.random() * 0.25,
          ang0, rad0,
        };
      });
      start = performance.now();
    }

    const ease = (t: number) => 1 - Math.pow(1 - t, 3);

    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      const elapsed = reduce ? DURATION * 2 : now - start;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, w, h);
      ctx!.globalCompositeOperation = "lighter";
      const cx = w / 2, cy = h / 2;

      for (const p of particles) {
        const raw = Math.min(1, Math.max(0, (elapsed / DURATION - p.delay) / (1 - p.delay * 0.6)));
        const e = ease(raw);
        let bx: number, by: number;
        if (raw < 1) {
          if (mode === "galaxy") {
            // Spin around the core while falling into place.
            const spin = (1 - e) * Math.PI * 2.2;
            const ang = p.ang0 + spin;
            const gx = cx + Math.cos(ang) * p.rad0 * (1 - e * 0.2);
            const gy = cy + Math.sin(ang) * p.rad0 * 0.55 * (1 - e * 0.2);
            bx = gx + (p.tx - gx) * e;
            by = gy + (p.ty - gy) * e;
          } else if (mode === "bloom") {
            const ang = p.ang0 + (1 - e) * 1.4;
            const gx = cx + Math.cos(ang) * p.rad0 * (1 + Math.sin(e * Math.PI) * 0.6);
            const gy = cy + Math.sin(ang) * p.rad0 * (1 + Math.sin(e * Math.PI) * 0.6);
            bx = gx + (p.tx - gx) * e;
            by = gy + (p.ty - gy) * e;
          } else {
            const sway = Math.sin(e * Math.PI) * (p.tx - cx) * 0.15;
            bx = p.sx + (p.tx - p.sx) * e + sway;
            by = p.sy + (p.ty - p.sy) * e;
          }
          p.x = bx; p.y = by;
        } else {
          // Formed: drift back to home, scatter from the pointer.
          const dx = p.x - mouse.x, dy = p.y - mouse.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 2500) {
            const f = (2500 - d2) / 2500;
            p.vx += (dx / Math.sqrt(d2 + 0.01)) * f * 1.6;
            p.vy += (dy / Math.sqrt(d2 + 0.01)) * f * 1.6;
          }
          p.vx += (p.tx - p.x) * 0.06;
          p.vy += (p.ty - p.y) * 0.06;
          p.vx *= 0.82; p.vy *= 0.82;
          p.x += p.vx; p.y += p.vy;
        }
        p.tw += 0.05;
        const glow = raw < 1 ? 0.55 + raw * 0.45 : 0.65 + Math.sin(p.tw) * 0.35;
        ctx!.globalAlpha = glow;
        ctx!.fillStyle = p.c;
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx!.fill();
      }
      ctx!.globalAlpha = 1;
      ctx!.globalCompositeOperation = "source-over";
    }

    build();
    raf = requestAnimationFrame(frame);

    let rt = 0;
    const onResize = () => {
      window.clearTimeout(rt);
      rt = window.setTimeout(() => { if (Math.abs(wrap!.clientWidth - w) > 4) build(); }, 200);
    };
    const onMove = (e: PointerEvent) => {
      const r = canvas!.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
    };
    const onLeave = () => { mouse.x = -9999; mouse.y = -9999; };
    window.addEventListener("resize", onResize);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; });
    io.observe(canvas);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(rt);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      io.disconnect();
    };
  }, [text, palette, mode, height, font, density]);

  return (
    <div ref={wrapRef} className={className} style={{ width: "100%", height }} role="img" aria-label={ariaLabel ?? text.replace(/\n/g, " ")}>
      <canvas ref={canvasRef} style={{ display: "block" }} />
    </div>
  );
}
