import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { generateText, streamText } from "ai";
import { getAiModel, aiTimeoutSignal } from "./ai-provider.server";
import { computeMetrics, derivePersona, type ActivityRow } from "./scoring";

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(4000),
});

const CoachInputSchema = z.object({
  messages: z.array(MessageSchema).min(1).max(20),
});

async function buildCoachSystemPrompt(supabase: any, userId: string): Promise<string> {
  const since = new Date();
  since.setDate(since.getDate() - 30);

  const [activitiesRes, profileRes] = await Promise.all([
    supabase
      .from("activities")
      .select("name,category,score,duration_minutes,activity_date")
      .gte("activity_date", since.toISOString().slice(0, 10)),
    supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
  ]);

  const rows = (activitiesRes.data ?? []) as ActivityRow[];
  const userName = profileRes.data?.full_name?.trim() || null;

  const last7Set = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7Set.add(d.toISOString().slice(0, 10));
  }
  const week = rows.filter((r) => last7Set.has(r.activity_date));
  const m = computeMetrics(week, 7);
  const persona = derivePersona(m);

  const byCat = new Map<string, number>();
  for (const r of week) byCat.set(r.category, (byCat.get(r.category) ?? 0) + r.duration_minutes);
  const catSummary = Array.from(byCat.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}: ${Math.round((v / 60) * 10) / 10}h`)
    .join(", ");

  const topDistractions = week
    .filter((r) => r.score <= -3)
    .reduce<Record<string, number>>((acc, r) => {
      acc[r.name] = (acc[r.name] ?? 0) + r.duration_minutes;
      return acc;
    }, {});
  const distractList =
    Object.entries(topDistractions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k, v]) => `${k} (${v}m)`)
      .join(", ") || "none significant";

  return `You are FocusFlow Coach, the AI productivity coach inside FocusFlow AI.
Be concrete, direct, and warm.${userName ? ` You are coaching ${userName}.` : ""} Reference the user's actual numbers. Never give generic motivational quotes.
If they ask "why was X low", point to actual data. Keep responses under 180 words. Use clean Markdown (short paragraphs, bullet points, bold metrics).
Style rules: Never use em-dashes. Use commas, periods, or colons instead.

User's last 7 days:
- FocusFlow Score: ${m.focusFlowScore}/100
- Productivity ${m.productivity}, Consistency ${m.consistency}, Focus ${m.focus}, Wellness ${m.wellness}
- Time by category: ${catSummary || "no data yet"}
- Learning: ${Math.round((m.learningMin / 60) * 10) / 10}h, Deep work: ${Math.round((m.deepWorkMin / 60) * 10) / 10}h
- Top distractions: ${distractList}
- Persona: ${persona.name}, ${persona.reason}`;
}

export const coachChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CoachInputSchema.parse(d))
  .handler(async ({ data, context }) => {
    const system = await buildCoachSystemPrompt(context.supabase, context.userId);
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
    const system = await buildCoachSystemPrompt(context.supabase, context.userId);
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
