import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { SolanaAppRoot } from "@/components/providers/SolanaAppRoot";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AgentJury — Two-Lane USDC Escrow & Dispute Resolution",
  description:
    "Escrow for human, company, and AI-agent jobs settling disputes via zero-knowledge proofs or sealed multi-vendor AI juries.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body className="min-h-screen bg-navy font-sans text-slate-100 antialiased">
        <SolanaAppRoot>
          <AppShell>{children}</AppShell>
        </SolanaAppRoot>
      </body>
    </html>
  );
}
