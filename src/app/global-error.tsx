"use client";

/** Last resort when the root layout itself fails: must render its own <html> and <body>. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "3rem 1.5rem", color: "#1e293b" }}>
        <main role="alert" style={{ maxWidth: 560, margin: "0 auto" }}>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 600 }}>XD Resource Portal could not load</h1>
          <p style={{ marginTop: "0.5rem", color: "#475569" }}>Please try again. If the problem persists, contact an administrator.</p>
          {error.digest && <p style={{ marginTop: "0.5rem", fontSize: "0.75rem", color: "#94a3b8" }}>Reference: {error.digest}</p>}
          <button type="button" onClick={reset} style={{ marginTop: "1rem", background: "#0f172a", color: "#fff", border: 0, borderRadius: 6, padding: "0.5rem 1rem", cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
