"use client";

/**
 * Draws Cosmo's whiteboard diagram shape by shape, like a teacher drawing live
 * (lines trace themselves, balls move along their path, graphs plot from left to right).
 * Shapes come from the video script; anything malformed is simply skipped.
 */

type Pt = [number, number];
export type Shape = {
  t?: string; color?: string; label?: string; text?: string;
  x1?: number; y1?: number; x2?: number; y2?: number;
  cx?: number; cy?: number; r?: number; x?: number; y?: number; w?: number; h?: number;
  points?: Pt[]; path?: Pt[];
  expr?: string; xmin?: number; xmax?: number; ymin?: number; ymax?: number;
};

const COLORS: Record<string, string> = { gold: "#f2c46d", violet: "#a48bff", cyan: "#5fe3f0", green: "#7dffb0", red: "#ff8a8a", white: "#f4f1ff" };
const n = (v: unknown, d = 50) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : d);
const pts = (v: unknown): Pt[] => (Array.isArray(v) ? v.filter((p) => Array.isArray(p) && p.length >= 2).map((p) => [n(p[0]), n(p[1])] as Pt).slice(0, 60) : []);

function smooth(points: Pt[]) {
  if (points.length < 2) return "";
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [px, py] = points[i - 1]; const [x, y] = points[i];
    const mx = (px + x) / 2; const my = (py + y) / 2;
    d += i === 1 ? ` L${mx},${my}` : ` Q${px},${py} ${mx},${my}`;
  }
  const last = points[points.length - 1];
  return d + ` L${last[0]},${last[1]}`;
}

/** Safely turn "x^2 - 2*sin(x)" into a function. Only maths characters are allowed. */
function compile(expr: string): ((x: number) => number) | null {
  const e = expr.toLowerCase().replace(/\s+/g, "").replace(/π/g, "pi");
  if (!/^[0-9x+\-*/().^,a-z]*$/.test(e) || e.length > 80) return null;
  const words = e.match(/[a-z]+/g) || [];
  const ok = new Set(["x", "sin", "cos", "tan", "sqrt", "abs", "log", "ln", "exp", "pi", "e"]);
  if (words.some((w) => !ok.has(w))) return null;
  const js = e.replace(/\^/g, "**").replace(/\bln\b/g, "log").replace(/\b(sin|cos|tan|sqrt|abs|log|exp)\b/g, "Math.$1").replace(/\bpi\b/g, "Math.PI").replace(/\be\b/g, "Math.E").replace(/(\d)(x|\()/g, "$1*$2").replace(/\)(x|\d|\()/g, ")*$1");
  try {
    // eslint-disable-next-line no-new-func
    const f = new Function("x", `"use strict";return (${js});`) as (x: number) => number;
    f(1);
    return f;
  } catch { return null; }
}

export default function AstraDiagram({ shapes, sceneMs }: { shapes: Shape[]; sceneMs: number }) {
  const list = (Array.isArray(shapes) ? shapes : []).slice(0, 14);
  if (!list.length) return null;
  const step = Math.min(1.6, Math.max(0.5, (sceneMs / 1000) * 0.7 / list.length));

  return (
    <svg className="adg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <defs>
        <marker id="adg-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke" /></marker>
        <filter id="adg-glow"><feGaussianBlur stdDeviation="0.6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {list.map((s, i) => {
        const c = COLORS[s.color || ""] || ["#f2c46d", "#a48bff", "#5fe3f0", "#7dffb0"][i % 4];
        const delay = `${(i * step).toFixed(2)}s`;
        const dur = `${Math.min(1.4, step * 1.1).toFixed(2)}s`;
        const draw = { stroke: c, style: { animationDelay: delay, animationDuration: dur } as React.CSSProperties, className: "adg-draw", pathLength: 1, fill: "none", strokeWidth: 0.9, filter: "url(#adg-glow)" };
        const lab = (x: number, y: number, t?: string) => t ? <text className="adg-fade" style={{ animationDelay: `${(i * step + 0.5).toFixed(2)}s` }} x={x} y={y} fill={c} fontSize="3.6" textAnchor="middle">{String(t).slice(0, 40)}</text> : null;
        switch (s.t) {
          case "line": case "arrow": {
            const x1 = n(s.x1), y1 = n(s.y1), x2 = n(s.x2), y2 = n(s.y2);
            return <g key={i}><line x1={x1} y1={y1} x2={x2} y2={y2} {...draw} markerEnd={s.t === "arrow" ? "url(#adg-head)" : undefined} />{lab((x1 + x2) / 2 + 3, (y1 + y2) / 2 - 2, s.label)}</g>;
          }
          case "circle": {
            const cx = n(s.cx), cy = n(s.cy), r = Math.max(1, Math.min(45, n(s.r, 10)));
            return <g key={i}><circle cx={cx} cy={cy} r={r} {...draw} />{lab(cx, cy - r - 2, s.label)}</g>;
          }
          case "rect": {
            const x = n(s.x), y = n(s.y), w = Math.min(100 - x, n(s.w, 20)), h = Math.min(100 - y, n(s.h, 10));
            return <g key={i}><rect x={x} y={y} width={w} height={h} rx="1" {...draw} />{lab(x + w / 2, y - 2, s.label)}</g>;
          }
          case "curve": {
            const p = pts(s.points);
            return p.length > 1 ? <g key={i}><path d={smooth(p)} {...draw} />{lab(p[p.length - 1][0], p[p.length - 1][1] - 3, s.label)}</g> : null;
          }
          case "dot": {
            const x = n(s.x), y = n(s.y); const path = pts(s.path);
            const d = path.length > 1 ? `M${path.map((q) => q.join(",")).join(" L")}` : "";
            return (
              <g key={i} className="adg-fade" style={{ animationDelay: delay }}>
                {d && <path d={d} stroke={c} strokeWidth="0.4" strokeDasharray="1.2 1.2" fill="none" opacity="0.45" />}
                <circle cx={d ? 0 : x} cy={d ? 0 : y} r="2.2" fill={c} filter="url(#adg-glow)">
                  {d && <animateMotion dur={`${Math.max(1.5, step * 2).toFixed(2)}s`} begin={`${(i * step + 0.3).toFixed(2)}s`} fill="freeze" path={d} calcMode="spline" keyTimes="0;1" keySplines="0.4 0 1 1" />}
                </circle>
                {s.label && <text x={(d ? path[0][0] : x) + 4} y={(d ? path[0][1] : y) - 3} fill={c} fontSize="3.6">{String(s.label).slice(0, 30)}</text>}
              </g>
            );
          }
          case "func": {
            const f = compile(String(s.expr || ""));
            if (!f) return null;
            const xmin = typeof s.xmin === "number" ? s.xmin : -5, xmax = typeof s.xmax === "number" && s.xmax > xmin ? s.xmax : xmin + 10;
            let ymin = typeof s.ymin === "number" ? s.ymin : NaN, ymax = typeof s.ymax === "number" ? s.ymax : NaN;
            const samples: [number, number][] = [];
            for (let k = 0; k <= 120; k++) { const X = xmin + ((xmax - xmin) * k) / 120; const Y = f(X); if (Number.isFinite(Y)) samples.push([X, Y]); }
            if (samples.length < 2) return null;
            if (!(ymax > ymin)) { ymin = Math.min(...samples.map((q) => q[1])); ymax = Math.max(...samples.map((q) => q[1])); if (ymax === ymin) { ymax += 1; ymin -= 1; } }
            const sx = (X: number) => 8 + ((X - xmin) / (xmax - xmin)) * 84;
            const sy = (Y: number) => 92 - ((Math.max(ymin, Math.min(ymax, Y)) - ymin) / (ymax - ymin)) * 84;
            const ax = xmin <= 0 && xmax >= 0 ? sx(0) : 8; const ay = ymin <= 0 && ymax >= 0 ? sy(0) : 92;
            const d = "M" + samples.map(([X, Y]) => `${sx(X).toFixed(2)},${sy(Y).toFixed(2)}`).join(" L");
            return (
              <g key={i}>
                <line x1="6" y1={ay} x2="95" y2={ay} stroke="#ffffff55" strokeWidth="0.4" markerEnd="url(#adg-head)" className="adg-fade" style={{ animationDelay: delay }} />
                <line x1={ax} y1="95" x2={ax} y2="5" stroke="#ffffff55" strokeWidth="0.4" markerEnd="url(#adg-head)" className="adg-fade" style={{ animationDelay: delay }} />
                <path d={d} {...draw} style={{ animationDelay: `${(i * step + 0.3).toFixed(2)}s`, animationDuration: "1.8s" }} />
                {lab(70, 10, s.label)}
              </g>
            );
          }
          case "text":
            return <text key={i} className="adg-fade" style={{ animationDelay: delay }} x={n(s.x)} y={n(s.y)} fill={c} fontSize="4" textAnchor="middle">{String(s.text || s.label || "").slice(0, 50)}</text>;
          default:
            return null;
        }
      })}
    </svg>
  );
}
