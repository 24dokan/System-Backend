'use client';
import { PoweredBy } from '@/components/PoweredBy';
import { ReactNode } from 'react';
import { withBase } from '@/lib/base';

export function AuthPage({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center justify-center gap-1">
          <img src={withBase('/logo.png')} alt="24Dokan" width={216} height={46} className="h-11 w-auto" />
          <PoweredBy center />
        </div>
        <div className="card p-6">
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="mb-5 mt-1 text-sm text-slate-500">{subtitle}</p>
          {children}
        </div>
        <p className="mt-4 text-center text-sm text-slate-500">{footer}</p>
      </div>
    </div>
  );
}
