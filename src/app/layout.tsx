import type { Metadata } from "next";
import Nav from "@/components/Nav";
import AskXOne from "@/components/AskXOne";
import "./globals.css";

export const metadata: Metadata = {
  title: "XOne",
  description: "Weekly KPI-based performance scoring",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full">
         <Nav>{children}</Nav>
         <AskXOne />
      </body>
    </html>
  );
}
