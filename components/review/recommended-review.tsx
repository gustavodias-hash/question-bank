"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CircleAlert } from "lucide-react";
import { PageHeading } from "@/components/shell/page-heading";
import { enumLabel, topicLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDataLocale } from "@/components/demo/demo-mode-context";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyBank, useEmptyBank } from "@/components/shared/empty-bank";
import { QuestionLanguageFilter, QuestionLanguageMark, SeeAllLanguages, useQuestionLanguageFilter } from "@/components/shared/question-language";
import type { ReviewItem } from "@/lib/types";

export function RecommendedReview() {
  const { t, formatNumber, formatPercent } = useI18n();
  const R = t.recommended;
  const noTopic = t.notebook.noTopic;
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const language = useQuestionLanguageFilter(() => { setLoading(true); setError(""); });
  const dataLocale = useDataLocale();
  useEffect(() => {
    if (!language.ready) return;
    const controller = new AbortController();
    // The language goes in the query, before the limit: 100 questions of this language, not what is left of 100.
    fetch(`/api/review?limit=100${language.query ? `&languages=${language.query}` : ""}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = (await response.json()) as { items?: ReviewItem[]; error?: string };
        if (!response.ok) throw new Error(payload.error);
        setItems(payload.items || []);
      })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : R.unavailableError); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, [language.ready, language.query, dataLocale]);

  const active = items.filter((item) => item.priorityLevel !== "Dominada" && item.status !== "Anulada");
  const emptyBank = useEmptyBank(!loading && !error && !active.length && !language.query);
  const subjects = useMemo(() => {
    const grouped = new Map<string, { discipline: string; topic: string; questions: number; high: number; score: number; mastery: number }>();
    for (const item of active) {
      const key = `${item.disciplineId}:${item.topicId || 0}:${item.topicName || ""}`;
      const current = grouped.get(key) || { discipline: item.disciplineName, topic: item.topicName ? topicLabel(t, item.topicName) : noTopic, questions: 0, high: 0, score: 0, mastery: item.topicMasteryPercent };
      current.questions += 1;
      current.high += item.priorityLevel === "Alta" ? 1 : 0;
      current.score = Math.max(current.score, item.priorityScore);
      grouped.set(key, current);
    }
    return [...grouped.values()].sort((a, b) => b.score - a.score).slice(0, 8);
  }, [active, t, noTopic]);

  function reviewHref() {
    const ids = active.slice(0, 20).map((item) => item.id);
    if (!ids.length) return null;
    const params = new URLSearchParams({ ids: ids.join(","), quantity: String(ids.length), mode: "Revisão recomendada", review: "1", autostart: "1" });
    return `/practice?${params}`;
  }

  return <>
    <PageHeading eyebrow={R.eyebrow} title={R.title} description={R.description} actions={reviewHref()?<Button asChild><a href={reviewHref()!}>{R.reviewNow} <ArrowRight /></a></Button>:<Button disabled>{R.reviewNow} <ArrowRight /></Button>} />
    <div className="mb-6 empty:hidden"><QuestionLanguageFilter filter={language} /></div>
    {error ? <Alert variant="destructive"><CircleAlert /><AlertTitle>{R.unavailable}</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : loading || emptyBank === null ? <Skeleton className="h-[80rem] rounded-lg" aria-hidden="true" /> : active.length ? <>
      <dl className="metric-strip mb-8">{([[R.priorityQuestions, active.length], [R.highPriority, active.filter((item) => item.priorityLevel === "Alta").length], [R.topicsInvolved, subjects.length]] as const).map(([label, value]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-3xl tabular-nums">{formatNumber(value)}</dd></div>)}</dl>
      <div className="grid gap-8 xl:grid-cols-[1.2fr_.8fr]">
        <section aria-labelledby="review-queue"><h2 id="review-queue" className="text-lg">{R.queue}</h2><ol className="mt-3 divide-y border-y">{active.slice(0, 20).map((item, index) => <li key={item.id} className="flex items-baseline gap-4 py-3"><span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{index + 1}</span><div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 font-medium">{R.queueItem(item.id, item.topicName ? topicLabel(t, item.topicName) : noTopic)} <QuestionLanguageMark language={item.language} shown={language.shown} /></p><p className="text-xs text-muted-foreground">{R.counts(item.disciplineName, item.errorCount, item.doubtCount, item.guessCount)}</p></div><p className="shrink-0 text-right text-xs tabular-nums text-muted-foreground"><span className={item.priorityLevel === "Alta" ? "block text-sm font-medium text-[var(--error)]" : "block text-sm"}>{enumLabel(t, "level", item.priorityLevel)}</span>{R.points(item.priorityScore)}</p></li>)}</ol></section>
        <section aria-labelledby="review-topics"><h2 id="review-topics" className="text-lg">{R.priorityTopics}</h2><ul className="mt-3 divide-y border-y">{subjects.map((subject) => <li key={`${subject.discipline}-${subject.topic}`} className="py-3"><div className="flex items-baseline justify-between gap-3"><p className="font-medium">{subject.topic}</p><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{R.questions(subject.questions)}</span></div><p className="text-xs text-muted-foreground">{subject.discipline}{subject.high ? <span className="text-[var(--error)]"> · {R.highCount(subject.high)}</span> : null}</p><div className="mt-2 flex items-center gap-3"><Progress value={subject.mastery} aria-label={R.masteryOf(subject.topic)} /><span className="w-10 text-right text-xs tabular-nums">{formatPercent(subject.mastery)}</span></div></li>)}</ul></section>
      </div>
    </> : emptyBank ? <EmptyBank /> : <section className="border-y py-6"><h2 className="font-semibold">{R.emptyTitle}</h2><p className="mt-1 text-sm text-muted-foreground">{R.emptyHint}</p><div className="mt-4 flex flex-wrap gap-2"><SeeAllLanguages filter={language} /><Button asChild variant="outline"><a href="/practice">{t.titles.practice}</a></Button></div></section>}
  </>;
}
