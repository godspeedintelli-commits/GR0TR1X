import type { Metadata } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
import { Instrument_Serif, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "gr0tr1x — Think Better. Learn Better. Grow Faster.",
  description:
    "One connected environment for learning, thinking and building. An intelligent tutor, thinking partners and a workshop — powered by a shared model of what you actually know.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      data-motion="full"
      data-sidebar="expanded"
      className={`${serif.variable} ${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <Script id="gx-prepaint" strategy="beforeInteractive">
          {`(function(){try{var t=localStorage.getItem('gr0tr1x_theme')||'dark';var m=localStorage.getItem('gr0tr1x_motion')||'full';var c=localStorage.getItem('gr0tr1x_sidebar_collapsed')==='1';var r=document.documentElement;if(t==='dark'||t==='light'){r.dataset.theme=t;r.style.colorScheme=t;}if(m==='full'||m==='reduced'){r.dataset.motion=m;}r.dataset.sidebar=c?'collapsed':'expanded';}catch(e){}})();`}
        </Script>
        {children}
      </body>
    </html>
  );
}
