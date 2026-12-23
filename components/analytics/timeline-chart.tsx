"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { useI18n } from "@/components/providers/i18n-provider";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { StatisticsData } from "@/lib/types";

/** Loaded with import() by the Analytics page, so that Recharts stays out of every other page. */
export default function TimelineChart({ timeline }: { timeline: StatisticsData["timeline"] }) {
  const S = useI18n().t.stats;
  return (
    <ChartContainer className="statistics-chart h-[300px] w-full aspect-auto" config={{ grossPercent: { label: S.grossShort, color: "var(--chart-1)" }, masteryPercent: { label: S.masteryShort, color: "var(--chart-2)" } }}>
      {/* The name goes on the chart: its <svg> is what takes the focus. */}
      <LineChart accessibilityLayer aria-label={S.chartLabel} aria-describedby="statistics-timeline-description" data={timeline} margin={{ left: 0, right: 36, top: 8, bottom: 0 }}><CartesianGrid vertical={false} /><XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={24} tick={{ fill: "var(--muted-foreground)" }} /><YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={34} tick={{ fill: "var(--muted-foreground)" }} /><ChartTooltip content={<ChartTooltipContent />} /><ChartLegend content={<ChartLegendContent />} /><Line isAnimationActive={false} type="monotone" dataKey="grossPercent" stroke="var(--color-grossPercent)" strokeWidth={2.5} dot={false} /><Line isAnimationActive={false} type="monotone" dataKey="masteryPercent" strokeDasharray="5 4" stroke="var(--color-masteryPercent)" strokeWidth={2.5} dot={{ r: 3, strokeWidth: 2, strokeDasharray: "none", fill: "var(--card)" }} /></LineChart>
    </ChartContainer>
  );
}
