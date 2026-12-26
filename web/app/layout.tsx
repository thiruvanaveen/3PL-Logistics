import type { Metadata } from 'next';
import './globals.css';
import { IconSprite } from '@/components/IconSprite';

export const metadata: Metadata = {
  title: 'Yardflow · Warehouse yard control',
  description: 'Live 3D view of a warehouse yard: trucks, forklifts, docks and shipment tracking.',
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
