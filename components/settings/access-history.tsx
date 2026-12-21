"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Skeleton } from "@/components/ui/skeleton";
import type { AccessEntry } from "@/lib/access-log";
import { intlLocale } from "@/lib/i18n/config";

/** The owner's 20 latest Google sign-ins. It loads on its own: a failure here never blocks the other settings. */
export function AccessHistory() {
  const { t, locale, formatDateTime } = useI18n();
  const S = t.settings;
  const [entries, setEntries] = useState<AccessEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/access-log", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error();
      const payload = await response.json() as { entries: AccessEntry[] };
      if (active) setEntries(payload.entries);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  const countries = new Intl.DisplayNames(intlLocale(locale), { type: "region", fallback: "code" });
  const countryName = (code: string | null) => code === "T1" ? S.accessTor : code ? countries.of(code) ?? code : S.accessUnknownCountry;

  return <section className="settings-access" aria-labelledby="settings-access-title">
    <header className="settings-heading"><h2 id="settings-access-title">{S.access}</h2><p>{S.accessHint}</p></header>
    {failed ? <p role="alert" className="settings-empty">{S.accessFailed}</p>
      : !entries ? <Skeleton className="h-11" aria-hidden="true" />
      : entries.length ? <ul>{entries.map((entry) => <li key={entry.id}>
        <time>{formatDateTime(entry.accessedAt)}</time>
        <span>{countryName(entry.country)}</span>
        <span>{entry.browser ?? S.accessUnknownBrowser}</span>
      </li>)}</ul>
      : <p className="settings-empty">{S.accessEmpty}</p>}
  </section>;
}
