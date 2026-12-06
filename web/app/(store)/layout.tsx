import type { ReactNode } from 'react';
import { StoreFooter, StoreHeader } from '@/components/store';
import { ShopProvider } from '@/lib/store';
import { CurrencyView, Repaint } from '@/components/currency';

export const metadata = { title: '24Dokan - shop from local sellers', description: 'Shop from many local sellers in one basket. Cash on delivery or bank transfer.' };

export default function StoreLayout({ children }: { children: ReactNode }) {
  return (
    <ShopProvider>
      <CurrencyView>
        <StoreHeader />
          <main className="min-h-[60vh] w-full px-4 py-6 md:px-8"><Repaint>{children}</Repaint></main>
        <StoreFooter />
      </CurrencyView>
    </ShopProvider>
  );
}
