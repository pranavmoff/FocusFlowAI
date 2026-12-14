import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { generateText, streamText } from "ai";
import { getAiModel, aiTimeoutSignal } from "./ai-provider.server";
import { computeMetrics, countValidActiveDays, derivePersona, type ActivityRow } from "./scoring";
import { getLocalDateInZone, shiftDateString } from "./date-utils";
import {
  fetchAllActivitiesInRange,
  fetchAllHabitCompletions,
  resolveUserTimeZone,
} from "./query-helpers.server";

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(4000),
});

const CoachInputSchema = z.object({
  messages: z.array(MessageSchema).min(1).max(20),
  timezone: z.string().max(80).optional(),
});

async function buildCoachSystemPrompt(
  supabase: any,
  userId: string,
  requestedTimeZone?: string,
): Promise<string> {
  const tz = await resolveUserTimeZone(supabase, userId, requestedTimeZone);
  const todayStr = getLocalDateInZone(tz);
  const since30Str = shiftDateString(todayStr, -29);
  const since7Str = shiftDateString(todayStr, -6);

  const [rows, habitCompletions, profileRes] = await Promise.all([
    fetchAllActivitiesInRange<ActivityRow>(supabase, userId, since30Str, todayStr),
    fetchAllHabitCompletions(supabase, userId, since7Str, todayStr),
    supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
  ]);

  const userName = profileRes.data?.full_name?.trim() || null;

  const week = rows.filter((r) => r.activity_date >= since7Str && r.activity_date <= todayStr);
  const m = computeMetrics(week, 7, habitCompletions.length);
  const persona = derivePersona(m);
  const activeDays7 = countValidActiveDays(week);
  const activeDays30 = countValidActiveDays(rows);

  const byCat = new Map<string, number>();
  for (const r of week) byCat.set(r.category, (byCat.get(r.category) ?? 0) + r.duration_minutes);
  const catSummary = Array.from(byCat.entries())
    .filter(([, mins]) => mins > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}: ${Math.round((v / 60) * 10) / 10}h (${v}m)`)
    .join(", ");

  const topDistractions = week
    .filter((r) => r.score <= -3)
    .reduce<Record<string, number>>((acc, r) => {
      acc[r.name] = (acc[r.name] ?? 0) + r.duration_minutes;
      return acc;
    }, {});
  const distractList =
    Object.entries(topDistractions)
      .filter(([, mins]) => mins > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k, v]) => `${k} (${v}m)`)
      .join(", ") || "none significant";

  return `You are FocusFlow Coach, the AI productivity coach inside FocusFlow AI.
Be concrete, direct, and warm.${userName ? ` You are coaching ${userName}.` : ""} Reference ONLY the verified user numbers below. Never invent statistics, never contradict the displayed scores, and never give generic motivational quotes.
If the user asks why a score is high or low, explain using the exact component scores and weights (40% Productivity, 30% Consistency, 20% Focus, 10% Wellness, minus 15% of Distraction score, plus up to +10 Habit check-in bonus).
Keep responses under 180 words. Use clean Markdown (short paragraphs, bullet points, bold metrics).
Style rules: Never use em-dashes. Use commas, periods, or colons instead.

Verified user metrics (7-day window ${since7Str} to ${todayStr}, timezone ${tz}):
- FocusFlow Score: ${m.focusFlowScore}/100
- Sub-scores: Productivity ${m.productivity}/100, Consistency ${m.consistency}/100 (${m.daysWithProductive}/7 productive days), Focus ${m.focus}/100, Wellness ${m.wellness}/100, Distraction ${m.distraction}/100 (-${Math.round(m.distraction * 0.15)} pts penalty), Habit Bonus +${m.habitBonus}/10 (${habitCompletions.length} check-ins)
- Active days: ${activeDays7}/7 in last 7 days; ${activeDays30}/30 in last 30 days
- Total tracked: ${Math.round((m.totalMin / 60) * 10) / 10}h (${m.totalMin}m)
- Time by category: ${catSummary || "no data yet"}
- Learning: ${Math.round((m.learningMin / 60) * 10) / 10}h, Deep work: ${Math.round((m.deepWorkMin / 60) * 10) / 10}h, Fitness: ${Math.round((m.fitnessMin / 60) * 10) / 10}h, Wellness: ${Math.round((m.wellnessMin / 60) * 10) / 10}h
- Top distractions: ${distractList}
- Persona: ${persona.name} (${persona.reason})`;
}

export const coachChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CoachInputSchema.parse(d))
  .handler(async ({ data, context }) => {
    const system = await buildCoachSystemPrompt(context.supabase, context.userId, data.timezone);
    try {
      const { text } = await generateText({
        model: getAiModel(),
        system,
        messages: data.messages,
        abortSignal: aiTimeoutSignal(),
      });
      return { reply: text };
    } catch (e) {
      console.error("[coach] ai failed", e);
      throw new Error("The coach is temporarily unavailable. Please try again in a moment.");
    }
  });

export const coachChatStream = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CoachInputSchema.parse(d))
  .handler(async ({ data, context }) => {
    const system = await buildCoachSystemPrompt(context.supabase, context.userId, data.timezone);
    let model;
    try {
      model = getAiModel();
    } catch (e) {
      console.error("[coach-stream] model setup failed", e);
      return new Response(
        JSON.stringify({
          error: "The AI coach is not configured or temporarily unavailable.",
        }),
        { status: 503, headers: { "Content-Type": "application/json" } },
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (obj: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        };
        let receivedText = false;
        let errored = false;
        let finishReason: string | undefined;

        try {
          const result = streamText({
            model,
            system,
            messages: data.messages,
            abortSignal: aiTimeoutSignal(30_000),
          });

          for await (const part of result.fullStream) {
            if (part.type === "text-delta" && part.text) {
              receivedText = true;
              send({ type: "delta", text: part.text });
            } else if (part.type === "finish") {
              finishReason = part.finishReason;
            } else if (part.type === "abort") {
              errored = true;
              send({
                type: "error",
                code: "timeout",
                message: "The response timed out. Please try again.",
              });
              break;
            } else if (part.type === "error") {
              errored = true;
              console.error("[coach-stream] stream part error", part.error);
              send({
                type: "error",
                code: "stream_error",
                message: "The coach hit an error while responding. Please try again.",
              });
              break;
            }
          }

          if (!errored) {
            if (!receivedText) {
              send({
                type: "error",
                code: "empty",
                message: "The coach returned an empty response. Please try again.",
              });
            } else {
              const incomplete =
                finishReason !== undefined && finishReason !== "stop" && finishReason !== "unknown";
              send({ type: "done", incomplete, finishReason });
            }
          }
        } catch (e: unknown) {
          const isTimeout =
            e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
          console.error("[coach-stream] failed", e);
          send({
            type: "error",
            code: isTimeout ? "timeout" : "stream_error",
            message: isTimeout
              ? "The response timed out. Please try again."
              : "The coach is temporarily unavailable. Please try again in a moment.",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  });
