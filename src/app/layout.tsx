import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "gr0tr1x — Think Better. Learn Better. Grow Faster.",
  description:
    "One connected environment for learning, thinking and building. An intelligent tutor, thinking partners and a workshop — powered by a shared model of what you actually know.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" data-motion="full" data-sidebar="expanded" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('gr0tr1x_theme');var m=localStorage.getItem('gr0tr1x_motion');var c=localStorage.getItem('gr0tr1x_sidebar_collapsed')==='1';var r=document.documentElement;if(t==='dark'||t==='light'){r.dataset.theme=t;r.style.colorScheme=t;}if(m==='full'||m==='reduced'){r.dataset.motion=m;}r.dataset.sidebar=c?'collapsed':'expanded';}catch(e){}})();",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
