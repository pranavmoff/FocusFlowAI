import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { generateText, Output } from "ai";
import { getAiModel, aiTimeoutSignal } from "./ai-provider.server";
import { formatDate, formatShortDate } from "./format";
import { getRollingPeriodRange, shiftDateString } from "./date-utils";
import {
  fetchAllActivitiesInRange,
  fetchAllHabitCompletions,
  resolveUserTimeZone,
} from "./query-helpers.server";
import { computeMetrics, countValidActiveDays, type ActivityRow } from "./scoring";

const PRODUCTIVE_CATS = new Set(["learning", "work", "fitness", "wellness"]);
const UNPRODUCTIVE_THRESHOLD = -2;

const PeriodSchema = z.object({
  period: z.enum(["weekly", "monthly", "yearly"]),
  timezone: z.string().max(80).optional(),
});

const NarrativeSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  patterns: z.array(z.string()).max(5),
  recommendations: z.array(z.string()).max(5),
});

export const generateReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => PeriodSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { period } = data;
    const tz = await resolveUserTimeZone(context.supabase, context.userId, data.timezone);
    const { startStr, endStr, totalDays } = getRollingPeriodRange(period, tz);

    const [list, habitCompletions] = await Promise.all([
      fetchAllActivitiesInRange<ActivityRow>(context.supabase, context.userId, startStr, endStr),
      fetchAllHabitCompletions(context.supabase, context.userId, startStr, endStr),
    ]);

    // Aggregate net minutes safely (respecting negative time adjustments)
    let prodMin = 0;
    let unprodMin = 0;
    let neutralMin = 0;
    const catMap = new Map<string, number>();
    const actMap = new Map<string, { minutes: number; productive: boolean }>();

    for (const r of list) {
      const isUnprod = r.score <= UNPRODUCTIVE_THRESHOLD;
      const isProd = !isUnprod && (PRODUCTIVE_CATS.has(r.category) || r.score >= 3);
      if (isUnprod) unprodMin += r.duration_minutes;
      else if (isProd) prodMin += r.duration_minutes;
      else neutralMin += r.duration_minutes;

      catMap.set(r.category, (catMap.get(r.category) ?? 0) + r.duration_minutes);
      const a = actMap.get(r.name) ?? { minutes: 0, productive: isProd };
      a.minutes += r.duration_minutes;
      actMap.set(r.name, a);
    }

    prodMin = Math.max(0, prodMin);
    unprodMin = Math.max(0, unprodMin);
    neutralMin = Math.max(0, neutralMin);

    const totalMin = prodMin + unprodMin + neutralMin;
    const productiveHours = +(prodMin / 60).toFixed(1);
    const unproductiveHours = +(unprodMin / 60).toFixed(1);
    const neutralHours = +(neutralMin / 60).toFixed(1);
    const totalHours = +(totalMin / 60).toFixed(1);
    const productivityPct = totalMin > 0 ? Math.round((prodMin / totalMin) * 100) : 0;
    const activeDays = countValidActiveDays(list);

    const metrics = computeMetrics(list, totalDays, habitCompletions.length);

    const byCategory = Array.from(catMap.entries())
      .filter(([, min]) => min > 0)
      .map(([category, min]) => ({ category, hours: +(min / 60).toFixed(1) }))
      .sort((a, b) => b.hours - a.hours);

    const topActivities = Array.from(actMap.entries())
      .filter(([, v]) => v.minutes > 0)
      .map(([name, v]) => ({
        name,
        hours: +(v.minutes / 60).toFixed(2),
        minutes: v.minutes,
        productive: v.productive,
      }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 8);

    // Per-day or per-month series built strictly on timezone-aligned YYYY-MM-DD boundaries
    const series: { label: string; productive: number; unproductive: number }[] = [];
    if (period === "weekly" || period === "monthly") {
      const days = period === "weekly" ? 7 : 30;
      for (let i = days - 1; i >= 0; i--) {
        const ds = shiftDateString(endStr, -i);
        const dayRows = list.filter((r) => r.activity_date === ds);
        let p = 0;
        let u = 0;
        for (const r of dayRows) {
          if (r.score <= UNPRODUCTIVE_THRESHOLD) u += r.duration_minutes;
          else if (PRODUCTIVE_CATS.has(r.category) || r.score >= 3) p += r.duration_minutes;
        }
        const label =
          period === "weekly"
            ? new Date(`${ds}T12:00:00Z`).toLocaleDateString("en-US", {
                weekday: "short",
                timeZone: "UTC",
              })
            : formatShortDate(ds);
        series.push({
          label,
          productive: +(Math.max(0, p) / 60).toFixed(2),
          unproductive: +(Math.max(0, u) / 60).toFixed(2),
        });
      }
    } else {
      // Yearly: 12 calendar month buckets ending at endStr's month
      const endYear = Number(endStr.slice(0, 4));
      const endMonth = Number(endStr.slice(5, 7)) - 1;
      const buckets = new Map<string, { p: number; u: number; label: string }>();
      for (let i = 11; i >= 0; i--) {
        const d = new Date(Date.UTC(endYear, endMonth - i, 1));
        const key = d.toISOString().slice(0, 7);
        buckets.set(key, {
          p: 0,
          u: 0,
          label: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }),
        });
      }
      for (const r of list) {
        const key = r.activity_date.slice(0, 7);
        const b = buckets.get(key);
        if (!b) continue;
        if (r.score <= UNPRODUCTIVE_THRESHOLD) b.u += r.duration_minutes;
        else if (PRODUCTIVE_CATS.has(r.category) || r.score >= 3) b.p += r.duration_minutes;
      }
      for (const b of buckets.values()) {
        series.push({
          label: b.label,
          productive: +(Math.max(0, b.p) / 60).toFixed(2),
          unproductive: +(Math.max(0, b.u) / 60).toFixed(2),
        });
      }
    }

    let narrative: z.infer<typeof NarrativeSchema> = {
      headline: list.length ? `Your ${period} snapshot` : "Not enough data yet",
      summary: list.length
        ? `You logged ${totalHours}h across ${activeDays} active ${activeDays === 1 ? "day" : "days"} in this ${period} window. ${productivityPct}% of your tracked time was productive.`
        : "Log some activities to see your AI-generated report.",
      patterns: [],
      recommendations: list.length
        ? []
        : ["Add a few activities on the Log page to unlock your report."],
    };

    if (list.length >= 3 && totalMin > 0) {
      try {
        const topCat = byCategory
          .slice(0, 5)
          .map((c) => `${c.category}: ${c.hours}h`)
          .join(", ");
        const topAct = topActivities
          .slice(0, 6)
          .map((a) => `${a.name} (${a.hours}h)`)
          .join(", ");
        const { experimental_output } = await generateText({
          model: getAiModel(),
          abortSignal: aiTimeoutSignal(),
          experimental_output: Output.object({ schema: NarrativeSchema }),
          prompt: `You are FocusFlow, a productivity coach. Write a ${period} report.
Range: ${startStr} to ${endStr} (${activeDays} of ${totalDays} active days).
FocusFlow Score: ${metrics.focusFlowScore}/100.
Total: ${totalHours}h tracked. Productive ${productiveHours}h, Unproductive ${unproductiveHours}h, Neutral ${neutralHours}h. Productive time share = ${productivityPct}%.
Top categories: ${topCat || "none"}.
Top activities: ${topAct || "none"}.

Style rules: Never use em-dashes. Use commas, periods, or colons instead. Cite ONLY the exact numbers above.

Return:
- headline: punchy 6-10 word title
- summary: 2-3 sentence narrative citing the actual numbers
- patterns: 3-5 specific observations grounded in the data (cite hours)
- recommendations: 3-5 concrete actions for the next ${period === "yearly" ? "quarter" : period === "monthly" ? "month" : "week"}`,
        });
        const validated = NarrativeSchema.safeParse(experimental_output);
        if (validated.success) {
          narrative = validated.data;
        }
      } catch (e) {
        console.error("[generateReport] AI narrative failed", e);
      }
    }

    return {
      period,
      range: {
        start: startStr,
        end: endStr,
        startLabel: formatDate(startStr),
        endLabel: formatDate(endStr),
      },
      totals: {
        totalHours,
        productiveHours,
        unproductiveHours,
        neutralHours,
        productivityPct,
        focusFlowScore: metrics.focusFlowScore,
        activeDays,
        totalDays,
        entries: list.length,
      },
      byCategory,
      topActivities,
      series,
      narrative,
    };
  });
