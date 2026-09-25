"use client";

import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";

interface Message {
   id: string;
   role: "user" | "assistant";
   content: string;
   toolsInvoked?: string[];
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
   const [messages, setMessages] = useState<Message[]>([]);
   const [input, setInput] = useState("");
   const [loading, setLoading] = useState(false);
   const [isOpen, setIsOpen] = useState(false);
   const messagesEndRef = useRef<HTMLDivElement>(null);
   const pathname = usePathname();
   const pageContext = extractPageContext(pathname);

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
               timestamp: new Date(now + 3),
            },
         ]);
      } finally {
         setLoading(false);
      }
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
      <div className="fixed bottom-6 right-6 z-50 flex h-[600px] w-[420px] flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
         <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
               <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#38bdf8] to-[#14b8a6] text-sm font-bold text-white">
                  X
               </span>
               <span className="text-sm font-semibold text-[#16213e]">Ask XOne</span>
            </div>
            <button
               onClick={() => setIsOpen(false)}
               className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
            >
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                  <path d="M18 6 6 18M6 6l12 12" />
               </svg>
            </button>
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
                     <p className="whitespace-pre-wrap">{msg.content}</p>
                     {msg.toolsInvoked && msg.toolsInvoked.length > 0 && (
                        <p className="mt-1.5 text-[10px] text-slate-400">
                           Sources: {msg.toolsInvoked.join(", ")}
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
