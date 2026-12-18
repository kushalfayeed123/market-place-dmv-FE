import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";

// Fonts load at runtime via <link> (build-time next/font fetching is blocked here).
const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,600;0,700;1,500;1,600&family=Inter:wght@400;500;600;700&display=swap";
import { MetaPixelPageView } from "@/components/analytics/MetaPixelPageView";
import { AuthProvider } from "@/context/AuthContext";

export const metadata: Metadata = {
  title: "Marketplace",
  description: "Multi-vendor marketplace with an agent-driven generative UI",
};

// Without this, mobile browsers fall back to a ~980px layout viewport and
// render the whole app zoomed out.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={FONTS_HREF} />
      </head>
      <Script
        id="meta-pixel"
        strategy="beforeInteractive"
        dangerouslySetInnerHTML={{
          __html: `!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '1541450244476892');`,
        }}
      />
      <body>
        <noscript>
          <img
            height="1"
            width="1"
            style={{ display: "none" }}
            src="https://www.facebook.com/tr?id=1541450244476892&ev=PageView&noscript=1"
            alt=""
          />
        </noscript>
        <MetaPixelPageView />
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
