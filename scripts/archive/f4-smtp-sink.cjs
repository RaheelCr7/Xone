/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * F4 verification helper — a local SMTP sink. It accepts mail on 127.0.0.1 and appends each message to a JSONL file.
 * It never relays anything: safe for exercising the real nodemailer transport without a mailbox.
 *   node scripts/archive/f4-smtp-sink.cjs [port] [outfile]
 */
const net = require("node:net");
const fs = require("node:fs");
const port = Number(process.argv[2] || 2525);
const out = process.argv[3] || "smtp-sink.jsonl";

net.createServer((socket) => {
   let mode = "cmd", data = "", from = "", to = [];
   const send = (line) => socket.write(line + "\r\n");
   send("220 xone-sink ESMTP");
   let buffer = "";
   socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      for (;;) {
         if (mode === "data") {
            const end = buffer.indexOf("\r\n.\r\n");
            if (end === -1) return;
            data = buffer.slice(0, end); buffer = buffer.slice(end + 5);
            fs.appendFileSync(out, JSON.stringify({ at: new Date().toISOString(), from, to, raw: data }) + "\n");
            send("250 queued"); mode = "cmd"; continue;
         }
         const nl = buffer.indexOf("\r\n");
         if (nl === -1) return;
         const line = buffer.slice(0, nl); buffer = buffer.slice(nl + 2);
         const up = line.toUpperCase();
         if (up.startsWith("EHLO")) { socket.write("250-xone-sink\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n"); }
         else if (up.startsWith("HELO")) send("250 xone-sink");
         else if (up.startsWith("AUTH")) send("235 2.7.0 accepted");
         else if (up.startsWith("MAIL FROM")) { from = line.slice(10); to = []; send("250 ok"); }
         else if (up.startsWith("RCPT TO")) { to.push(line.slice(8)); send("250 ok"); }
         else if (up === "DATA") { mode = "data"; send("354 go"); }
         else if (up === "QUIT") { send("221 bye"); socket.end(); return; }
         else send("250 ok");
      }
   });
   socket.on("error", () => {});
}).listen(port, "127.0.0.1", () => console.log(`SMTP sink on ${port} -> ${out}`));
