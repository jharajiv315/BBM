import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { ToastProvider } from "@/components/toast";
import "./globals.css";

const font = Inter({
  subsets: ["latin"],
  variable: "--font-app",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://bbm-smoky-kappa.vercel.app"),
  title: "BBM Attendance",
  description: "Attendance and leave for Berry Blast Media",
  openGraph: {
    title: "BBM Attendance",
    description: "Check-ins, leaves & approvals for the Berry Blast Media team.",
    url: "https://bbm-smoky-kappa.vercel.app",
    siteName: "BBM Attendance",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "BBM Attendance — Berry Blast Media" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "BBM Attendance",
    description: "Check-ins, leaves & approvals for the Berry Blast Media team.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFFFFF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html suppressHydrationWarning lang="en" className={font.variable}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
