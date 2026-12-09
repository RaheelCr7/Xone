import type { Metadata } from "next";
import Nav from "@/components/Nav";
import AskXOne from "@/components/AskXOne";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "XD Resource Portal",
    template: "%s · XD Resource Portal",
  },
  applicationName: "XD Resource Portal",
  description: "Xpert Digital's people and project planning portal",
};

// Runs before first paint so a dark-mode user never sees a white flash.
const THEME_SCRIPT = `(function(){try{var s=localStorage.getItem("xone-theme");var d=s==="dark"||(s!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">
         <Nav>{children}</Nav>
         <AskXOne />
      </body>
    </html>
  );
}
