"use client";

import { useState } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";

/**
 * One page of a list that is already in the browser, so that hundreds of rows are never drawn at
 * once. `scope` names what is listed (filters, tab): when it changes, the list starts over.
 */
export function useListPage<T>(items: T[], size: number, scope = "") {
  const [position, setPosition] = useState({ scope, page: 0 });
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(position.scope === scope ? position.page : 0, pages - 1);
  return {
    shown: items.slice(page * size, (page + 1) * size),
    pager: { page, pages, onPage: (next: number) => setPosition({ scope, page: next }) },
  };
}

export function ListPager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  const P = useI18n().t.pager;
  if (pages < 2) return null;
  return <nav aria-label={P.label} className="flex flex-wrap items-center justify-between gap-3 py-4">
    <Button type="button" variant="outline" disabled={page === 0} onClick={() => onPage(page - 1)}>{P.previous}</Button>
    <span aria-live="polite" className="text-sm tabular-nums text-muted-foreground">{P.page(page + 1, pages)}</span>
    <Button type="button" variant="outline" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}>{P.next}</Button>
  </nav>;
}
