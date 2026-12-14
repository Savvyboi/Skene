import type { ReactNode } from "react";
import "@/app/globals.css";

export default function MockPaymentLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fi">
      <body className="min-h-screen bg-paper text-ink font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
