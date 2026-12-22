"use client";

import { useEffect, useState } from "react";
import { FileUp, Plus } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";

/**
 * Whether the bank has no question at all, to tell "nothing answered yet" from "nothing to answer".
 * It asks the API once, and only when `ask` is true (the page has nothing to list). It is `null`
 * while the answer is on its way, and `false` when the request fails: the page keeps its own text.
 */
export function useEmptyBank(ask: boolean): boolean | null {
  const [empty, setEmpty] = useState<boolean | null>(null);
  useEffect(() => {
    if (!ask || empty !== null) return;
    const controller = new AbortController();
    async function count() {
      const response = await fetch("/api/questions?count=1", { cache: "no-store", signal: controller.signal });
      const payload = await response.json() as { total?: number };
      return response.ok && payload.total === 0;
    }
    void count().catch(() => false).then((result) => { if (!controller.signal.aborted) setEmpty(result); });
    return () => controller.abort();
  }, [ask, empty]);
  return ask ? empty : false;
}

/** The first step of a new bank: import an exam or write a question. */
export function EmptyBank({ heading: Heading = "h2" }: { heading?: "h2" | "h3" }) {
  const E = useI18n().t.emptyBank;
  return <section data-empty-bank="" className="border-y py-6">
    <Heading className="text-lg font-semibold">{E.title}</Heading>
    <p className="mt-1 text-sm text-muted-foreground">{E.hint}</p>
    <div className="mt-4 flex flex-wrap gap-2">
      <Button asChild><a href="/import"><FileUp aria-hidden="true" /> {E.import}</a></Button>
      <Button asChild variant="outline"><a href="/questions/new"><Plus aria-hidden="true" /> {E.create}</a></Button>
    </div>
  </section>;
}
