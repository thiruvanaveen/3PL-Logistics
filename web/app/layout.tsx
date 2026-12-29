import type { Metadata, Viewport } from 'next';
import './globals.css';
import { IconSprite } from '@/components/IconSprite';

export const metadata: Metadata = {
  title: 'Yardflow · Warehouse yard control',
  description: 'Live 3D view of a warehouse yard: trucks, forklifts, docks and shipment tracking.',
};

// viewport-fit=cover lets the layout use the full screen on notched phones; safe-area padding is added in CSS
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FFFFFF' },
    { media: '(prefers-color-scheme: dark)', color: '#211912' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <body>
        <IconSprite />
        {children}
      </body>
    </html>
  );
}
