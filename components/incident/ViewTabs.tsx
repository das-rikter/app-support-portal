"use client";

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useIncidentStore } from '@/store/useIncidentStore';
import type { IncidentView } from '@/types/incident';

const TABS: { id: IncidentView; label: string }[] = [
  { id: 'overview',   label: 'Overview' },
  { id: 'products',   label: 'Product & Ownership' },
  { id: 'process',    label: 'Process & Reliability' },
];

export const VIEW_IDS = TABS.map((t) => t.id);

export function ViewTabs() {
  const activeView = useIncidentStore((s) => s.activeView);
  const setView = useIncidentStore((s) => s.setView);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // The active tab is also kept in the URL (?view=...) so it survives a reload
  // and can be bookmarked. The range parameters are kept when switching tabs.
  function selectTab(id: IncidentView) {
    setView(id);
    const params = new URLSearchParams(searchParams.toString());
    if (id === 'overview') params.delete('view');
    else params.set('view', id);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <nav className="sticky top-0 z-40 bg-card border-b border-border -mx-6 mb-4">
      <div className="flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => selectTab(tab.id)}
            className={cn(
              'px-4 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors',
              activeView === tab.id
                ? 'text-[#d66a06] border-[#d66a06]'
                : 'text-muted-foreground border-transparent hover:text-foreground'
            )}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
    </nav>
  );
}
