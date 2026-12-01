"use client";

import type { ReactNode } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

/**
 * Safe Markdown + maths renderer for Astra's answers.
 * Maths written as $...$ (inline) or $$...$$ (own line) is drawn properly with KaTeX,
 * so students see x², fractions and roots the way a textbook writes them.
 * No raw HTML from the model is ever injected; only KaTeX's own output.
 */

function mathHtml(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: "ignore", trust: false, output: "html" });
  } catch {
    return "";
  }
}

function MathView({ tex, display }: { tex: string; display: boolean }) {
  const html = mathHtml(tex, display);
  if (!html) return <code>{tex}</code>;
  return display
    ? <div className="am-math" dangerouslySetInnerHTML={{ __html: html }} />
    : <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\$\$[^$]+\$\$|\\\([^)]*?\\\)|\$[^$\n]+?\$|\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0; let m: RegExpExecArray | null; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${i++}`;
    if (t.startsWith("$$")) out.push(<MathView key={k} tex={t.slice(2, -2)} display={false} />);
    else if (t.startsWith("\\(")) out.push(<MathView key={k} tex={t.slice(2, -2)} display={false} />);
    else if (t.startsWith("$")) out.push(<MathView key={k} tex={t.slice(1, -1)} display={false} />);
    else if (t.startsWith("**")) out.push(<strong key={k}>{inline(t.slice(2, -2), k)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k}>{t.slice(1, -1)}</code>);
    else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function AstraMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let code: string[] | null = null;
  let math: string[] | null = null;
  let para: string[] = [];
  const flushPara = () => { if (para.length) { blocks.push(<p key={blocks.length}>{inline(para.join(" "), `p${blocks.length}`)}</p>); para = []; } };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((it, n) => <li key={n}>{inline(it, `l${blocks.length}-${n}`)}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    list = null;
  };
  for (const raw of lines) {
    if (code) {
      if (raw.trim().startsWith("```")) { blocks.push(<pre key={blocks.length}>{code.join("\n")}</pre>); code = null; }
      else code.push(raw);
      continue;
    }
    if (math) {
      if (raw.trim().endsWith("$$") || raw.trim().endsWith("\\]")) {
        math.push(raw.trim().replace(/(\$\$|\\\])$/, ""));
        blocks.push(<MathView key={blocks.length} tex={math.join("\n")} display />);
        math = null;
      } else math.push(raw);
      continue;
    }
    const line = raw.trimEnd();
    const tl = line.trim();
    if (tl.startsWith("```")) { flushPara(); flushList(); code = []; continue; }
    // $$ ... $$ or \[ ... \] on their own line(s)
    const oneLine = /^(?:\$\$([\s\S]+)\$\$|\\\[([\s\S]+)\\\])$/.exec(tl);
    if (oneLine) { flushPara(); flushList(); blocks.push(<MathView key={blocks.length} tex={oneLine[1] ?? oneLine[2]} display />); continue; }
    if (tl === "$$" || tl === "\\[" || (tl.startsWith("$$") && !tl.slice(2).includes("$$")) || (tl.startsWith("\\[") && !tl.includes("\\]"))) {
      flushPara(); flushList(); math = [tl.replace(/^(\$\$|\\\[)/, "")]; continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const ol = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (h) { flushPara(); flushList(); blocks.push(<h4 key={blocks.length}>{inline(h[2], `h${blocks.length}`)}</h4>); }
    else if (ol) { flushPara(); if (!list || !list.ordered) { flushList(); list = { ordered: true, items: [] }; } list.items.push(ol[2]); }
    else if (ul) { flushPara(); if (!list || list.ordered) { flushList(); list = { ordered: false, items: [] }; } list.items.push(ul[1]); }
    else if (!tl) { flushPara(); flushList(); }
    else if (/^-{3,}$/.test(tl)) { flushPara(); flushList(); blocks.push(<hr key={blocks.length} />); }
    else { flushList(); para.push(tl); }
  }
  if (code) blocks.push(<pre key={blocks.length}>{(code as string[]).join("\n")}</pre>);
  if (math) blocks.push(<MathView key={blocks.length} tex={(math as string[]).join("\n")} display />);
  flushPara(); flushList();
  return <div className="ai-md">{blocks}</div>;
}
