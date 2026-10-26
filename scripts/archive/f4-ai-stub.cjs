/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * F4 verification helper — a deterministic OpenAI-compatible stand-in for a chat provider.
 * It is NOT a live model: it maps a question to tool calls, then answers ONLY from the tool results it is handed.
 * Its purpose is to exercise the real route, real HTTP wire format, real tool authorization and the real database.
 *   node scripts/archive/f4-ai-stub.cjs [port]        MODE=timeout|error|slow to simulate provider failures
 */
const http = require("node:http");
const port = Number(process.argv[2] || 4010);
let MODE = process.env.MODE || "normal";

const pick = (q) => {
   q = q.toLowerCase();
   if (q.includes("bench")) return ["getBenchResources", {}];
   if (q.includes("shared")) return ["getSharedResources", {}];
   if (q.includes("leave today")) return ["getLeaveToday", {}];
   if (q.includes("available next month")) return ["getBenchResources", { horizon: "30_DAYS" }];
   if (q.includes("waiting for scoring") || q.includes("waiting for my scoring")) return ["getMyScoringWork", {}];
   if (q.includes("leadership")) return ["getProjectLeadershipReadiness", {}];
   if (q.includes("assigned to artea")) return ["searchProjects", { name: "Artea" }];
   if (q.includes("performance score")) return ["getMyPerformance", {}];
   if (q.includes("attention")) return ["getMyAttention", {}];
   if (q.includes("why is") && q.includes("leave")) return ["getPersonAvailability", { name: "Emma" }];
   if (q.includes("organization summary")) return ["getManagement360", {}];
   return null;
};

http.createServer((req, res) => {
   const control = /^\/__mode\/(normal|timeout|error)$/.exec(req.url || "");
   if (control) { MODE = control[1]; res.writeHead(200); return res.end(MODE); }
   let body = "";
   req.on("data", (c) => (body += c));
   req.on("end", () => {
      if (MODE === "timeout") return; // never answer
      if (MODE === "error") { res.writeHead(500); return res.end("upstream exploded: secret-internal-detail"); }
      const send = (message) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 10 } })); };
      const { messages } = JSON.parse(body);
      const question = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
      const tools = messages.filter((m) => m.role === "tool");
      if (tools.length === 0) {
         const chosen = pick(question);
         if (!chosen) return send({ content: "I can only answer using XOne tools.", tool_calls: [] });
         return send({ content: "", tool_calls: [{ id: "call_1", type: "function", function: { name: chosen[0], arguments: JSON.stringify(chosen[1]) } }] });
      }
      const last = tools[tools.length - 1].content;
      if (question.toLowerCase().includes("assigned to artea") && tools.length === 1) {
         try {
            const list = JSON.parse(last);
            const project = (Array.isArray(list) ? list : list.projects ?? []).find((p) => /artea/i.test(p.name || ""));
            if (project) return send({ content: "", tool_calls: [{ id: "call_2", type: "function", function: { name: "getProjectDetails", arguments: JSON.stringify({ projectId: project.id }) } }] });
         } catch { /* fall through to a plain answer */ }
      }
      send({ content: `TOOL_DATA ${last}`, tool_calls: [] });
   });
}).listen(port, "127.0.0.1", () => console.log(`AI stub (${MODE}) listening on ${port}`));
