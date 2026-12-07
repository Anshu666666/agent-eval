import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Suspense } from "react";
import { Toaster } from "@/components/ui/toast";
import { WorkspaceGate } from "@/components/workspace-gate";
import { GridPattern } from "@/components/landing/GridPattern";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "eval_lens • Text-to-SQL & Calibrated Evaluation Harness",
  description:
    "End-to-end Text-to-SQL & Visual Analytics Agent paired with sqlglot AST guardrails, DuckDB Verifier Judges, and Rogan-Gladen calibration.",
  icons: {
    icon: "/icon.svg",
  },
  openGraph: {
    title: "eval_lens • Text-to-SQL & Calibrated Evaluation Harness",
    description:
      "Measure silent wrong answers, AST compliance, and statistical judge calibration over 100k Olist orders.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider>
            <Toaster>
              <GridPattern />
              <Suspense fallback={null}>
                <WorkspaceGate />
              </Suspense>
              {children}
            </Toaster>
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
