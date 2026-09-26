"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import SimpleMarkdown from "@/components/ui/SimpleMarkdown";

interface Message {
   id: string;
   role: "user" | "assistant";
   content: string;
   toolsInvoked?: string[];
   failed?: boolean;
   interactionId?: number;
   feedback?: "UP" | "DOWN";
   timestamp: Date;
}

const SUGGESTED_QUESTIONS = [
   "Who is on Bench?",
   "Who becomes available next month?",
   "Show critical resource shortages",
   "Which projects are losing capacity?",
   "Find Java developers available at least 50%",
   "Show open resource requests",
   "Which skills have the biggest shortage?",
   "Give me a management summary",
];

const SOURCE_LABELS: [RegExp, string][] = [
   [/leave|availability|unavailable/i, "Leave"],
   [/bench|resource|shared|release|workforce|forecast|capacity/i, "Resources"],
   [/project|readiness/i, "Projects"],
   [/perform|scoring|360/i, "Performance"],
   [/attention/i, "Attention"],
   [/request|candidate|demand/i, "Resource requests"],
   [/skill/i, "Skills"],
];

const TOOL_PAGES: [RegExp, string, string][] = [
   [/bench/i, "Bench", "/resources/bench"],
   [/leave|availability|unavailable/i, "Team leave", "/leave/team"],
   [/readiness/i, "Project readiness", "/admin/project-readiness"],
   [/attention/i, "Attention Centre", "/attention"],
   [/scoringwork/i, "My scoring work", "/team"],
   [/myperformance/i, "My scorecard", "/me"],
   [/shared|resourcedetails|searchresources|workforce/i, "Allocation Board", "/resources"],
   [/project/i, "Projects", "/resources/my-projects"],
   [/request|candidate|demand/i, "Resource demand", "/admin/resource-demand"],
   [/forecast|release|capacity|overallocation/i, "Forecast", "/admin/resource-forecast"],
];

function pageLinks(tools: string[]): { label: string; href: string }[] {
   const seen = new Map<string, string>();
   for (const tool of tools) for (const [pattern, label, href] of TOOL_PAGES) if (pattern.test(tool)) { seen.set(href, label); break; }
   return [...seen].slice(0, 3).map(([href, label]) => ({ label, href }));
}

function sourceLabels(tools: string[]): string {
   const labels = new Set<string>();
   for (const tool of tools) for (const [pattern, label] of SOURCE_LABELS) if (pattern.test(tool)) { labels.add(label); break; }
   return [...labels].join(", ") || "XOne data";
}

function extractPageContext(pathname: string): { pageType?: string; entityId?: number } {
   if (!pathname) return {};
   const parts = pathname.split("/").filter(Boolean);

   if (parts[0] === "resources" && parts[1] && parts[1] !== "bench" && parts[1] !== "upcoming-releases" && parts[1] !== "requests") {
      return { pageType: "resource", entityId: Number(parts[1]) || undefined };
   }
   if (parts[0] === "admin" && parts[1] === "projects" && parts[2]) {
      return { pageType: "project", entityId: Number(parts[2]) || undefined };
   }
   if (parts[0] === "admin" && parts[1] === "resource-demand" && parts[2]) {
      return { pageType: "resourceRequest", entityId: Number(parts[2]) || undefined };
   }
   if (parts[0] === "admin" && parts[1] === "resource-forecast") {
      return { pageType: "forecast" };
   }
   return {};
}

export default function AskXOne() {
   const [messages, setMessages] = useState<Message[]>(() => {
      // Restore this browser session's conversation (the panel starts closed, so this cannot cause a hydration mismatch).
      try {
         const saved = typeof window === "undefined" ? null : sessionStorage.getItem("xone-ai-chat");
         return saved ? (JSON.parse(saved) as Message[]).map((m) => ({ ...m, timestamp: new Date(m.timestamp) })) : [];
      } catch { return []; }
   });
   const [input, setInput] = useState("");
   const [loading, setLoading] = useState(false);
   const [isOpen, setIsOpen] = useState(false);
   const messagesEndRef = useRef<HTMLDivElement>(null);
   const pathname = usePathname();
   const pageContext = extractPageContext(pathname);
   const [elapsed, setElapsed] = useState(0);
   const [lastQuestion, setLastQuestion] = useState<string | null>(null);

   // Keep the conversation for the browser session (closing the panel or changing page no longer wipes it).
   useEffect(() => {
      try { sessionStorage.setItem("xone-ai-chat", JSON.stringify(messages.slice(-30))); } catch { /* ignore */ }
   }, [messages]);
   useEffect(() => {
      if (!loading) return;
      const timer = setInterval(() => setElapsed((seconds) => seconds + 1), 1000);
      return () => clearInterval(timer);
   }, [loading]);

   useEffect(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
   }, [messages]);

   async function sendMessage(question: string) {
      if (!question.trim() || loading) return;

      // eslint-disable-next-line react-hooks/purity
      const now = Date.now();
      const userMsg: Message = {
         id: now.toString(),
         role: "user",
         content: question,
         timestamp: new Date(now),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setLastQuestion(question);
      setElapsed(0);
      setLoading(true);

      try {
         const history = messages.map((m) => ({ role: m.role, content: m.content }));
         const response = await fetch("/api/ai/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question, conversationHistory: history, context: pageContext }),
         });

         const data = await response.json();

         if (response.ok) {
            setMessages((prev) => [
               ...prev,
               {
                  id: (now + 1).toString(),
                  role: "assistant",
                  content: data.content,
                  toolsInvoked: data.toolsInvoked,
                  interactionId: data.interactionId,
                  timestamp: new Date(now + 1),
               },
            ]);
         } else {
            setMessages((prev) => [
               ...prev,
               {
                  id: (now + 2).toString(),
                  role: "assistant",
                  content: data.error || "Sorry, something went wrong. Please try again.",
                  failed: true,
                  timestamp: new Date(now + 2),
               },
            ]);
         }
      } catch {
         setMessages((prev) => [
            ...prev,
            {
               id: (now + 3).toString(),
               role: "assistant",
               content: "XOne AI is temporarily unavailable. Please try again later.",
               failed: true,
               timestamp: new Date(now + 3),
            },
         ]);
      } finally {
         setLoading(false);
      }
   }

   async function sendFeedback(message: Message, feedback: "UP" | "DOWN") {
      if (!message.interactionId || message.feedback) return;
      setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, feedback } : m)));
      try {
         await fetch("/api/ai/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ interactionId: message.interactionId, feedback }) });
      } catch { /* feedback is best-effort */ }
   }

   function handleSubmit(e: React.FormEvent) {
      e.preventDefault();
      sendMessage(input);
   }

   if (!isOpen) {
      return (
         <button
            onClick={() => setIsOpen(true)}
            className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#38bdf8] to-[#14b8a6] text-white shadow-lg transition hover:scale-105 active:scale-95"
            title="Ask XOne"
         >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6">
               <path d="M12 2a3 3 0 0 0-3 3v1a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
               <path d="M5 10a7 7 0 0 0 14 0" />
               <path d="M12 17v4" />
               <path d="M8 21h8" />
            </svg>
         </button>
      );
   }

   return (
      <div className="fixed bottom-6 right-6 z-50 flex h-[600px] w-[460px] max-w-[calc(100vw-2rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
         <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
               <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#38bdf8] to-[#14b8a6] text-sm font-bold text-white">
                  X
               </span>
               <span className="text-sm font-semibold text-[#16213e]">Ask XOne</span>
            </div>
            <div className="flex items-center gap-1">
            {messages.length > 0 && (
               <button onClick={() => { setMessages([]); setLastQuestion(null); }} className="rounded-full px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100" title="Start a new conversation">New chat</button>
            )}
            <button
               onClick={() => setIsOpen(false)}
               className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
            >
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                  <path d="M18 6 6 18M6 6l12 12" />
               </svg>
            </button>
            </div>
         </div>

         <div className="flex-1 overflow-y-auto px-4 py-3">
            {messages.length === 0 && (
               <div className="flex h-full flex-col items-center justify-center text-center">
                  <p className="text-sm font-medium text-[#16213e]">Ask XOne anything</p>
                  <p className="mt-1 text-xs text-slate-400">Resources, projects, demand, performance...</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                     {SUGGESTED_QUESTIONS.map((q) => (
                        <button
                           key={q}
                           onClick={() => sendMessage(q)}
                           className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200"
                        >
                           {q}
                        </button>
                     ))}
                  </div>
               </div>
            )}

            {messages.map((msg) => (
               <div key={msg.id} className={`mb-3 flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                     className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                        msg.role === "user"
                           ? "bg-[#16213e] text-white"
                           : "bg-slate-100 text-slate-700"
                     }`}
                  >
                     {msg.role === "user" ? <p className="whitespace-pre-wrap">{msg.content}</p> : <SimpleMarkdown text={msg.content} />}
                     {msg.role === "assistant" && msg.failed && msg.id === messages[messages.length - 1]?.id && lastQuestion && !loading && (
                        <button onClick={() => sendMessage(lastQuestion)} className="mt-2 rounded-full bg-white px-3 py-1 text-xs font-medium text-sky-700 hover:bg-sky-50">Try again</button>
                     )}
                     {msg.role === "assistant" && !msg.failed && msg.toolsInvoked && pageLinks(msg.toolsInvoked).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                           {pageLinks(msg.toolsInvoked).map((page) => (
                              <Link key={page.href} href={page.href} className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-50">Open {page.label} →</Link>
                           ))}
                        </div>
                     )}
                     {msg.role === "assistant" && msg.interactionId && (
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-400">
                           <span>Was this helpful?</span>
                           <button onClick={() => sendFeedback(msg, "UP")} disabled={!!msg.feedback} aria-label="Helpful" className={`rounded px-1.5 py-0.5 ${msg.feedback === "UP" ? "bg-emerald-100 text-emerald-700" : "hover:bg-white"} disabled:cursor-default`}>Yes</button>
                           <button onClick={() => sendFeedback(msg, "DOWN")} disabled={!!msg.feedback} aria-label="Not helpful" className={`rounded px-1.5 py-0.5 ${msg.feedback === "DOWN" ? "bg-rose-100 text-rose-700" : "hover:bg-white"} disabled:cursor-default`}>No</button>
                        </div>
                     )}
                     {msg.toolsInvoked && msg.toolsInvoked.length > 0 && (
                        <p className="mt-1.5 text-[10px] text-slate-400">
                           Based on: {sourceLabels(msg.toolsInvoked)}
                        </p>
                     )}
                  </div>
               </div>
            ))}

            {loading && (
               <div className="mb-3 flex justify-start">
                  <div className="rounded-2xl bg-slate-100 px-3.5 py-2.5">
                     <div className="flex gap-1">
                        <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: "0ms" }} />
                        <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: "150ms" }} />
                        <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: "300ms" }} />
                     </div>
                     <p className="mt-1.5 text-[11px] text-slate-500">
                        {elapsed < 4 ? "Checking XOne data…" : elapsed < 12 ? "Putting the answer together…" : "Still working — larger questions can take up to 30 seconds."}
                     </p>
                  </div>
               </div>
            )}

            <div ref={messagesEndRef} />
         </div>

         <form onSubmit={handleSubmit} className="border-t border-slate-100 px-4 py-3">
            <div className="flex gap-2">
               <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about resources, projects, demand..."
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-sky-400 focus:outline-none"
                  disabled={loading}
               />
               <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#16213e] text-white transition hover:opacity-90 disabled:opacity-40"
               >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                     <path d="m22 2-7 20-4-9-9-4Z" />
                     <path d="M22 2 11 13" />
                  </svg>
               </button>
            </div>
         </form>
      </div>
   );
}
