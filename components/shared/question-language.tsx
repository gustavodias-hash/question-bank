"use client";

import { useEffect, useId, useState } from "react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Button } from "@/components/ui/button";
import { getMeta } from "@/lib/client-meta";
import { questionLanguageCode, questionLanguageName, type QuestionLanguage } from "@/lib/question-language";

/** Languages of the questions in the bank; null while loading, empty when they cannot be read. */
export function useBankLanguages(): QuestionLanguage[] | null {
  const [languages, setLanguages] = useState<QuestionLanguage[] | null>(null);
  useEffect(() => {
    let current = true;
    const load = () => getMeta()
      .then((meta) => { if (current) setLanguages(meta.languages ?? []); })
      .catch(() => { if (current) setLanguages((known) => known ?? []); });
    void load();
    window.addEventListener("bank-meta-changed", load);
    return () => { current = false; window.removeEventListener("bank-meta-changed", load); };
  }, []);
  return languages;
}

/**
 * The "Question language" filter of one page. It exists only when the bank has questions in more
 * than one language, starts in the interface language (and follows it) and, once the person
 * chooses, keeps that choice until they leave the page. Nothing is stored.
 * A list waits for `ready` before its first request, so it never mixes languages for a moment.
 * `onChange` runs when the applied language changes for any reason (a click, the interface language,
 * the bank), during the render, so it may only set state of the page: first page, loading...
 */
export function useQuestionLanguageFilter(onChange?: () => void) {
  const { locale } = useI18n();
  const available = useBankLanguages();
  const [choice, setChoice] = useState<QuestionLanguage | "all" | null>(null);
  const shown = (available?.length ?? 0) > 1;
  const initial = available?.includes(locale) ? locale : "all";
  const value = !shown ? "all" : choice === "all" || (choice && available?.includes(choice)) ? choice : initial;
  const query = value === "all" ? "" : value;
  const [applied, setApplied] = useState(query);
  if (applied !== query) { setApplied(query); onChange?.(); }
  return {
    ready: available !== null,
    shown,
    available: available ?? [],
    value,
    /** Value of the `languages` parameter; empty means every language. */
    query,
    choose: setChoice,
  };
}

export type QuestionLanguageFilterState = ReturnType<typeof useQuestionLanguageFilter>;

/** All / Portuguese / English. Renders nothing when the bank has a single language. */
export function QuestionLanguageFilter({ filter }: { filter: QuestionLanguageFilterState }) {
  const { t, locale } = useI18n();
  const name = useId();
  if (!filter.shown) return null;
  return <fieldset data-question-language-filter="" className="question-language-filter">
    <legend>{t.questionLanguage.filter}</legend>
    <div>
      {(["all", ...filter.available] as const).map((option) => <label key={option}>
        <input type="radio" name={name} value={option} checked={filter.value === option} onChange={() => filter.choose(option)} />
        <span>{option === "all" ? t.questionLanguage.all : questionLanguageName(locale, option)}</span>
      </label>)}
    </div>
  </fieldset>;
}

/** Offered where a list came out empty in the chosen language. Renders nothing when every language is already shown. */
export function SeeAllLanguages({ filter, variant = "outline", size, className }: { filter: QuestionLanguageFilterState; variant?: "outline" | "link"; size?: "sm"; className?: string }) {
  const { t } = useI18n();
  if (!filter.query) return null;
  function showAll() {
    filter.choose("all");
    // This button goes away with the choice: the focus goes to the same choice in the filter.
    document.querySelector<HTMLElement>("[data-question-language-filter] input[value=all]")?.focus();
  }
  return <Button type="button" variant={variant} size={size} className={className} onClick={showAll}>{t.questionLanguage.seeAll}</Button>;
}

/** Discreet PT / EN mark of one question; the full name is for screen readers. */
export function QuestionLanguageMark({ language, shown }: { language: string | null | undefined; shown: boolean }) {
  const { locale } = useI18n();
  if (!shown || !language) return null;
  return <span data-question-language={language} className="question-language-mark">
    <span aria-hidden="true">{questionLanguageCode(language)}</span>
    <span className="sr-only">{questionLanguageName(locale, language)}</span>
  </span>;
}
