"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SOURCE_TYPES } from "@/lib/canonical-values";
import {
  ArrowRight,
  CircleAlert,
  RotateCcw,
  StarOff,
} from "lucide-react";
import { toast } from "sonner";
import { getMeta } from "@/lib/client-meta";
import { PageHeading } from "@/components/shell/page-heading";
import { enumLabel, topicLabel } from "@/lib/i18n/labels";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDataLocale } from "@/components/demo/demo-mode-context";
import { ListPager, useListPage } from "@/components/shared/list-pager";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyBank, useEmptyBank } from "@/components/shared/empty-bank";
import { QuestionLanguageFilter, QuestionLanguageMark, SeeAllLanguages, useQuestionLanguageFilter } from "@/components/shared/question-language";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { addDays, browserTimeZone, studyCalendar } from "@/lib/time-zone";
import type { Discipline, ReviewItem, Topic } from "@/lib/types";
import { firstById, useFocusAfter } from "@/hooks/use-focus-after";

type Meta = { disciplines: Discipline[]; topics: Topic[] };

const PAGE_SIZE = 50;

const initialFilters = {
  disciplineId: "all",
  topicId: "all",
  subtopic: "",
  board: "",
  contest: "",
  sourceType: "all",
  period: "all",
  reason: "all",
  status: "all",
};

/** Study days of the period, which the API reads in the same time zone. */
function periodDays(period: string): Record<string, string> {
  if (period === "all") return {};
  const timeZone = browserTimeZone();
  const today = studyCalendar(timeZone).dayOf(Date.now());
  const back = period === "7d" ? 6 : period === "30d" ? 29 : 0;
  return { from: addDays(today, -back), to: today, timeZone };
}

function statusTone(status: string) {
  if (status === "Dominada") return "tone-success";
  if (status === "Melhorando") return "tone-info";
  return "tone-warning";
}

function priorityTone(priority: string) {
  if (priority === "Alta") return "tone-error";
  if (priority === "Média") return "tone-warning";
  if (priority === "Dominada") return statusTone("Dominada");
  return "tone-neutral";
}

export function ErrorNotebook() {
  const { t, formatNumber, formatDate: formatLocaleDate } = useI18n();
  const N = t.notebook;
  const formatDate = (value?: string | null) => value ? formatLocaleDate(value, { dateStyle: "short" }) : N.notReviewed;
  const [meta, setMeta] = useState<Meta>({ disciplines: [], topics: [] });
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState(initialFilters);
  const [quantity, setQuantity] = useState("10");
  const [customQuantity, setCustomQuantity] = useState("15");
  const [loading, setLoading] = useState(true);
  const [listError, setError] = useState("");
  // Kept apart: a list that loads well must not hide that the filters could not.
  const [catalogError, setCatalogError] = useState("");
  const error = listError || catalogError;
  // Text filters wait for a pause in typing; selects are one choice and load at once.
  const typing = useRef(false);
  const focusAfter = useFocusAfter();

  const language = useQuestionLanguageFilter();
  const dataLocale = useDataLocale();
  const { shown, pager } = useListPage(items, PAGE_SIZE, JSON.stringify([filters, language.query]));

  const topics = useMemo(
    () => meta.topics.filter((topic) => filters.disciplineId === "all" || topic.disciplineId === Number(filters.disciplineId)),
    [meta.topics, filters.disciplineId],
  );

  useEffect(() => {
    getMeta()
      .then((payload) => {
        setMeta(payload);
      })
      .catch((reason) => setCatalogError(reason instanceof Error ? reason.message : N.filtersFailed));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, [dataLocale]);

  useEffect(() => {
    if (!language.ready) return;
    const controller = new AbortController();
    let timeout = 0;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ limit: "250" });
        if (language.query) params.set("languages", language.query);
        if (filters.disciplineId !== "all") params.set("disciplineId", filters.disciplineId);
        if (filters.topicId !== "all") params.set("topicId", filters.topicId);
        if (filters.subtopic.trim()) params.set("subtopic", filters.subtopic.trim());
        if (filters.board.trim()) params.set("board", filters.board.trim());
        if (filters.contest.trim()) params.set("contest", filters.contest.trim());
        if (filters.sourceType !== "all") params.set("sourceType", filters.sourceType);
        if (filters.reason !== "all") params.set("reason", filters.reason);
        if (filters.status !== "all") params.set("status", filters.status);
        for (const [name, value] of Object.entries(periodDays(filters.period))) params.set(name, value);
        const response = await fetch(`/api/review?${params}`, { cache: "no-store", signal: controller.signal });
        const payload = (await response.json()) as { items?: ReviewItem[]; total?: number; error?: string };
        if (!response.ok) throw new Error(payload.error);
        setItems(payload.items || []);
        setTotal(Number(payload.total || 0));
      } catch (reason) {
        if ((reason as Error).name !== "AbortError") {
          setError(reason instanceof Error ? reason.message : N.loadFailed);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    if (typing.current) timeout = window.setTimeout(load, 300); else void load();
    typing.current = false;
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the error text depends on the locale; switching locale does not reload the data
  }, [filters, language.ready, language.query, dataLocale]);

  function updateFilter(name: keyof typeof initialFilters, value: string) {
    typing.current = name === "subtopic" || name === "board" || name === "contest";
    setFilters((current) => ({
      ...current,
      [name]: value,
      ...(name === "disciplineId" ? { topicId: "all" } : {}),
    }));
  }

  function clearFilters() {
    setFilters(initialFilters);
    // Both buttons that call this go away or turn off with the filters.
    document.getElementById("notebook-filters")?.focus();
  }

  async function unmark(questionId: number) {
    const next = shown.slice(shown.findIndex((item) => item.id === questionId) + 1).find((item) => item.manualMarked);
    focusAfter(() => firstById(next && `notebook-unmark-${next.id}`, "page-title"));
    // Optimistic: the mark leaves the screen at once and comes back if the server refuses.
    const setMarked = (manualMarked: boolean) => setItems((current) => current.map((item) => item.id === questionId ? { ...item, manualMarked } : item));
    setMarked(false);
    try {
      const response = await fetch("/api/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ questionId, marked: false }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error);
      toast.success(N.unmarked);
    } catch (reason) {
      setMarked(true);
      toast.error(reason instanceof Error && reason.message ? reason.message : N.unmarkFailed);
    }
  }

  function reviewHref() {
    const candidates = items.filter((item) => item.status !== "Anulada");
    const requested = quantity === "all" ? candidates.length : quantity === "custom" ? Number(customQuantity) : Number(quantity);
    const ids = candidates.slice(0, Math.max(1, requested || 1)).map((item) => item.id);
    if (!ids.length) return null;
    const params = new URLSearchParams({ ids: ids.join(","), quantity: String(ids.length), mode: "Caderno", review: "1", autostart: "1" });
    return `/practice?${params}`;
  }

  const start = reviewHref();
  const activeFilters = Object.entries(filters).filter(([name, value]) => value !== initialFilters[name as keyof typeof initialFilters]).length;
  const emptyBank = useEmptyBank(!loading && !error && !items.length && !activeFilters && !language.query);
  const highPriority = items.filter((item) => item.priorityLevel === "Alta").length;

  return (
    <>
      <PageHeading
        eyebrow={N.eyebrow}
        title={N.title}
        description={N.description}
      />

      <dl className="metric-strip mb-6">
        <Metric label={N.inNotebook} value={formatNumber(total)} detail={N.inNotebookDetail} />
        <Metric label={N.highPriority} value={formatNumber(highPriority)} detail={N.highPriorityDetail} />
      </dl>

      {/* The one primary action of the page: how many, then start. */}
      <section aria-label={N.startReview} className="flex flex-wrap items-end gap-3">
        <FilterSelect label={N.quantityToReview} value={quantity} onChange={setQuantity} options={["5", "10", "20", "all", "custom"].map((value) => ({ value, label: value === "all" ? N.allQuestions : value === "custom" ? N.customQuantity : N.questions(value) }))} />
        {quantity === "custom" ? <TextFilter label={N.quantity} value={customQuantity} onChange={setCustomQuantity} type="number" /> : null}
        {start ? <Button asChild><a href={start}>{N.startReview} <ArrowRight /></a></Button> : <Button disabled>{N.startReview} <ArrowRight /></Button>}
        <Button asChild variant="link" className="sm:ml-auto"><a href="/review">{N.recommended}</a></Button>
      </section>

      <div className="mt-6 empty:hidden"><QuestionLanguageFilter filter={language} /></div>
      <details className="my-6 border-y py-1">
        <summary id="notebook-filters" className="control-focus min-h-11 cursor-pointer content-center text-sm font-semibold">{N.filters}{activeFilters ? <span className="ml-2 font-normal text-muted-foreground">{N.activeFilters(activeFilters)}</span> : null}</summary>
        <div className="grid gap-4 pt-2 pb-5 sm:grid-cols-2 xl:grid-cols-4">
          <FilterSelect label={N.subject} value={filters.disciplineId} onChange={(value) => updateFilter("disciplineId", value)} options={[{ value: "all", label: N.allFemale }, ...meta.disciplines.map((item) => ({ value: String(item.id), label: item.name }))]} />
          <FilterSelect label={N.topic} value={filters.topicId} onChange={(value) => updateFilter("topicId", value)} options={[{ value: "all", label: N.allMale }, ...topics.map((item) => ({ value: String(item.id), label: item.name }))]} />
          <TextFilter label={N.subtopic} value={filters.subtopic} onChange={(value) => updateFilter("subtopic", value)} />
          <TextFilter label={N.board} value={filters.board} onChange={(value) => updateFilter("board", value)} />
          <TextFilter label={N.contest} value={filters.contest} onChange={(value) => updateFilter("contest", value)} />
          <FilterSelect label={N.source} value={filters.sourceType} onChange={(value) => updateFilter("sourceType", value)} options={["all", ...SOURCE_TYPES].map((value) => ({ value, label: value === "all" ? N.allFemale : enumLabel(t, "sourceType", value) }))} />
          <FilterSelect label={N.period} value={filters.period} onChange={(value) => updateFilter("period", value)} options={[{ value: "all", label: N.general }, { value: "today", label: N.today }, { value: "7d", label: N.days7 }, { value: "30d", label: N.days30 }]} />
          <FilterSelect label={N.reason} value={filters.reason} onChange={(value) => updateFilter("reason", value)} options={["all", "Erro", "Dúvida", "Chute", "Manual"].map((value) => ({ value, label: value === "all" ? N.allMale : N.reasons[value] ?? value }))} />
          <FilterSelect label={N.progress} value={filters.status} onChange={(value) => updateFilter("status", value)} options={["all", "Em revisão", "Melhorando", "Dominada"].map((value) => ({ value, label: value === "all" ? N.allFemale : enumLabel(t, "reviewStatus", value) }))} />
          <div className="flex items-end"><Button variant="outline" className="w-full" disabled={!activeFilters} onClick={clearFilters}><RotateCcw /> {N.clearFilters}</Button></div>
        </div>
      </details>

      {error ? <Alert variant="destructive" className="mb-6"><CircleAlert /><AlertTitle>{N.unavailable}</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
      {loading || emptyBank === null ? <Skeleton className="h-[75rem] rounded-lg" aria-hidden="true" /> : items.length ? (
        <Card className="overflow-hidden shadow-none">
          <div className="overflow-x-auto">
            <Table className="responsive-table [--table-min-width:70rem]">
              <TableHeader><TableRow><TableHead className="min-w-16">ID</TableHead><TableHead className="w-[30%] min-w-[240px]">{N.colClassification}</TableHead><TableHead className="min-w-28">{N.colSource}</TableHead><TableHead className="min-w-40">{N.colLastAttempt}</TableHead><TableHead className="min-w-36">{N.colHistory}</TableHead><TableHead className="min-w-40">{N.colState}</TableHead><TableHead className="min-w-28 text-right">{N.colAction}</TableHead></TableRow></TableHeader>
              <TableBody>{shown.map((item) => (
                <TableRow key={item.id}>
                  <TableCell data-col="id" data-label="ID" className="font-mono text-xs">#{item.id}</TableCell>
                  <TableCell data-col="classification" data-label={N.colClassification}><p className="flex flex-wrap items-center gap-2 font-medium">{item.disciplineName} <QuestionLanguageMark language={item.language} shown={language.shown} /></p><p className="text-xs text-muted-foreground">{item.topicName ? topicLabel(t, item.topicName) : N.noTopic}{item.subtopic ? ` · ${item.subtopic}` : ""}{item.board ? ` · ${item.board}` : ""}{item.year ? ` · ${item.year}` : ""}</p></TableCell>
                  <TableCell data-col="source" data-label={N.colSource}><Badge variant="outline">{enumLabel(t, "sourceType", item.sourceType)}</Badge>{item.manualMarked ? <Badge className="ml-1" variant="secondary">{N.flagged}</Badge> : null}</TableCell>
                  <TableCell data-label={N.colLastAttempt} className="text-sm"><p>{formatDate(item.lastAttemptAt)}</p><p className="text-xs text-muted-foreground">{item.lastResult ? enumLabel(t, "result", item.lastResult) : N.manualOnly}</p><p className="mt-1 text-xs text-muted-foreground">{N.reviewed(formatDate(item.lastReviewedAt))}</p></TableCell>
                  <TableCell data-label={N.colHistory} className="text-xs tabular-nums">{N.attempts(item.attemptCount)}<br />{N.counts(item.errorCount, item.doubtCount, item.guessCount)}</TableCell>
                  <TableCell data-label={N.colState}><div className="flex flex-col items-start gap-1"><Badge variant="outline" className={statusTone(item.reviewStatus)}>{enumLabel(t, "reviewStatus", item.reviewStatus)}</Badge><Badge variant="outline" className={priorityTone(item.priorityLevel)}>{N.priority(enumLabel(t, "level", item.priorityLevel), item.priorityScore)}</Badge></div></TableCell>
                  <TableCell data-col="action" data-label={N.colAction} className="text-right">{item.manualMarked ? <Button id={`notebook-unmark-${item.id}`} size="sm" variant="ghost" onClick={() => unmark(item.id)}><StarOff /> {N.unmark}</Button> : <span className="text-xs text-muted-foreground">{N.automatic}</span>}</TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          </div>
          <div className="border-t px-4 empty:hidden"><ListPager {...pager} /></div>
        </Card>
      ) : emptyBank ? <EmptyBank /> : (
        <section className="border-y py-6"><h2 className="font-semibold">{N.emptyTitle}</h2><p className="mt-1 text-sm text-muted-foreground">{N.emptyHint}</p><div className="mt-4 flex flex-wrap gap-2"><SeeAllLanguages filter={language} />{activeFilters ? <Button variant="outline" onClick={clearFilters}><RotateCcw /> {N.clearFilters}</Button> : <Button asChild variant="outline"><a href="/practice">{t.titles.practice}</a></Button>}</div></section>
      )}
    </>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-3xl tabular-nums">{value}</dd><dd className="mt-1 text-xs text-muted-foreground">{detail}</dd></div>;
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }> }) {
  return <div><Label className="mb-2">{label}</Label><Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>;
}

function TextFilter({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return <div><Label className="mb-2">{label}</Label><Input aria-label={label} type={type} value={value} min={type === "number" ? 1 : undefined} onChange={(event) => onChange(event.target.value)} /></div>;
}
