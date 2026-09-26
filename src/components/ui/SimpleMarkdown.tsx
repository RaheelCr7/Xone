import type { ReactNode } from "react";
import Link from "next/link";

// Small, dependency-free renderer for the subset of Markdown the assistant uses. It builds React elements only
// (no HTML injection): bold, italic, inline code, headings, bullet/numbered lists, tables and paragraphs.

function inline(text: string, keyBase: string): ReactNode[] {
   const parts: ReactNode[] = [];
   const pattern = /(\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)/g;
   let last = 0;
   let index = 0;
   for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      if (match.index > last) parts.push(text.slice(last, match.index));
      const token = match[0];
      const key = `${keyBase}-${index++}`;
      if (token.startsWith("[")) {
         const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
         // Only in-app paths become links; anything else is shown as plain text (no external or script URLs).
         if (link && /^\/(?!\/)[A-Za-z0-9/_\-?=&%.]*$/.test(link[2])) parts.push(<Link key={key} href={link[2]} className="font-medium text-sky-700 underline decoration-sky-300 hover:text-sky-900">{link[1]}</Link>);
         else parts.push(link ? link[1] : token);
      } else if (token.startsWith("**")) parts.push(<strong key={key} className="font-semibold text-[#16213e]">{token.slice(2, -2)}</strong>);
      else if (token.startsWith("`")) parts.push(<code key={key} className="rounded bg-white/70 px-1 text-[0.85em]">{token.slice(1, -1)}</code>);
      else parts.push(<em key={key}>{token.slice(1, -1)}</em>);
      last = match.index + token.length;
   }
   if (last < text.length) parts.push(text.slice(last));
   return parts;
}

const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const isSeparator = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());

export default function SimpleMarkdown({ text }: { text: string }) {
   const lines = text.replace(/\r/g, "").split("\n");
   const blocks: ReactNode[] = [];
   let i = 0;
   while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      if (isTableRow(line) && i + 1 < lines.length && isSeparator(lines[i + 1])) {
         const header = cells(line);
         const rows: string[][] = [];
         i += 2;
         while (i < lines.length && isTableRow(lines[i])) { rows.push(cells(lines[i])); i++; }
         blocks.push(
            <div key={`t${i}`} className="my-2 overflow-x-auto rounded-lg bg-white">
               <table className="min-w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500"><tr>{header.map((h, c) => <th key={c} className="px-2 py-1.5 font-medium">{inline(h, `th${c}`)}</th>)}</tr></thead>
                  <tbody>{rows.map((row, r) => <tr key={r} className="border-b border-slate-100 last:border-0">{row.map((cell, c) => <td key={c} className="px-2 py-1.5">{inline(cell, `td${r}-${c}`)}</td>)}</tr>)}</tbody>
               </table>
            </div>,
         );
         continue;
      }

      const heading = /^#{1,4}\s+(.*)$/.exec(line);
      if (heading) { blocks.push(<p key={`h${i}`} className="mt-2 mb-1 font-semibold text-[#16213e]">{inline(heading[1], `h${i}`)}</p>); i++; continue; }

      if (/^\s*([-*•])\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
         const ordered = /^\s*\d+[.)]\s+/.test(line);
         const items: string[] = [];
         while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/.test(lines[i]) : /^\s*([-*•])\s+/.test(lines[i]))) {
            items.push(lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*([-*•])\s+/, ""));
            i++;
         }
         const List = ordered ? "ol" : "ul";
         blocks.push(<List key={`l${i}`} className={`my-1.5 space-y-0.5 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>{items.map((item, n) => <li key={n}>{inline(item, `li${i}-${n}`)}</li>)}</List>);
         continue;
      }

      const paragraph: string[] = [];
      while (i < lines.length && lines[i].trim() && !isTableRow(lines[i]) && !/^#{1,4}\s/.test(lines[i]) && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) { paragraph.push(lines[i]); i++; }
      if (paragraph.length === 0) { i++; continue; }
      blocks.push(<p key={`p${i}`} className="my-1.5">{inline(paragraph.join(" "), `p${i}`)}</p>);
   }
   return <div className="leading-relaxed">{blocks}</div>;
}
