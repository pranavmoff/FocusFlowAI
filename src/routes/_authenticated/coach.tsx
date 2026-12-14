import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect, useMemo } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { coachChatStream } from "@/lib/coach.functions";
import { getMyProfile } from "@/lib/profile.functions";
import { getBrowserTimeZone } from "@/lib/date-utils";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { Send, Sparkles, Bot, User, Square, RotateCcw, AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/coach")({
  head: () => ({ meta: [{ title: "AI Coach | FocusFlow AI" }] }),
  component: Coach,
});

interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  error?: string;
  incomplete?: boolean;
}

const SUGGESTIONS = [
  "Why was my productivity low this week?",
  "What's my biggest distraction?",
  "What should I focus on tomorrow?",
  "How do I improve my FocusFlow score?",
];

const STREAM_TIMEOUT_MS = 35_000;

function extractFirstName(fullName: string | null | undefined): string | null {
  const trimmed = fullName?.trim();
  if (!trimmed) return null;
  const first = trimmed.split(/\s+/)[0]?.trim();
  return first || null;
}

function Coach() {
  const streamChat = useServerFn(coachChatStream);
  const fetchProfile = useServerFn(getMyProfile);
  const profileQ = useQuery({
    queryKey: ["my-profile"],
    queryFn: () => fetchProfile({}),
    staleTime: 5 * 60_000,
  });

  const firstName = useMemo(
    () => extractFirstName(profileQ.data?.profile?.full_name),
    [profileQ.data?.profile?.full_name],
  );

  const greetingText = useMemo(() => {
    const addressee = firstName ?? "there";
    return `Hey ${addressee}, I'm your FocusFlow coach. I've read your last 30 days of activity. Ask me anything about your focus, distractions, or how to level up.`;
  }, [firstName]);

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const displayedMessages = useMemo<Msg[]>(
    () => [{ id: "greeting", role: "assistant", content: greetingText }, ...messages],
    [greetingText, messages],
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayedMessages, loading]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  function stopStreaming() {
    abortRef.current?.abort();
  }

  async function send(text: string, retryMessages?: Msg[]) {
    const trimmed = text.trim();
    if (!trimmed && !retryMessages) return;
    if (loading) return;

    const conversationBase = retryMessages ?? [
      ...messages,
      { id: crypto.randomUUID(), role: "user" as const, content: trimmed },
    ];
    const assistantId = crypto.randomUUID();

    if (!retryMessages) {
      setInput("");
    }
    setMessages([...conversationBase, { id: assistantId, role: "assistant", content: "" }]);
    setLoading(true);
    setStreamingId(assistantId);

    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timeoutHandle = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, STREAM_TIMEOUT_MS);

    try {
      const payloadMessages = conversationBase
        .filter((m) => m.content.trim().length > 0 && !m.error)
        .slice(-20)
        .map(({ role, content }) => ({ role, content }));

      const response = await streamChat({
        data: { messages: payloadMessages, timezone: getBrowserTimeZone() },
        signal: controller.signal,
      });

      if (!(response instanceof Response)) {
        throw new Error("Unexpected response from coach.");
      }

      if (!response.ok) {
        let message = "The coach is temporarily unavailable. Please try again in a moment.";
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson?.error) message = errJson.error;
        } catch {
          // ignore non-JSON error body
        }
        throw new Error(message);
      }

      if (!response.body) {
        throw new Error("The coach response stream was empty. Please try again.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";
      let streamCompleted = false;
      let streamIncomplete = false;
      let streamError: string | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const clean = line.trim();
          if (!clean) continue;
          let event: {
            type?: string;
            text?: string;
            message?: string;
            incomplete?: boolean;
          };
          try {
            event = JSON.parse(clean);
          } catch {
            continue;
          }

          if (event.type === "delta" && typeof event.text === "string") {
            accumulated += event.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: accumulated } : m)),
            );
          } else if (event.type === "error") {
            streamError = event.message || "The coach encountered an error while responding.";
            streamIncomplete = accumulated.length > 0;
          } else if (event.type === "done") {
            streamCompleted = true;
            streamIncomplete = Boolean(event.incomplete);
          }
        }
      }

      if (buffer.trim()) {
        try {
          const tail = JSON.parse(buffer.trim()) as {
            type?: string;
            text?: string;
            message?: string;
            incomplete?: boolean;
          };
          if (tail.type === "delta" && typeof tail.text === "string") {
            accumulated += tail.text;
          } else if (tail.type === "error") {
            streamError = tail.message || "The coach encountered an error while responding.";
            streamIncomplete = accumulated.length > 0;
          } else if (tail.type === "done") {
            streamCompleted = true;
            streamIncomplete = Boolean(tail.incomplete);
          }
        } catch {
          // Incomplete trailing JSON line means truncated stream
          streamIncomplete = true;
        }
      }

      if (!streamCompleted && !streamError) {
        streamIncomplete = true;
        if (!accumulated) {
          streamError = "The response ended unexpectedly. Please try again.";
        }
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: accumulated,
                error: streamError,
                incomplete: streamIncomplete,
              }
            : m,
        ),
      );
    } catch (e: unknown) {
      const isAbort = e instanceof Error && e.name === "AbortError";
      const message = timedOut
        ? "The coach timed out while responding. Please try again."
        : isAbort
          ? "Response stopped."
          : e instanceof Error && e.message
            ? e.message
            : "The coach is temporarily unavailable. Please try again in a moment.";

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                error: message,
                incomplete: m.content.trim().length > 0,
              }
            : m,
        ),
      );
    } finally {
      window.clearTimeout(timeoutHandle);
      abortRef.current = null;
      setLoading(false);
      setStreamingId(null);
    }
  }

  function retryLast() {
    if (loading) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUserIdx === -1) return;
    const cutoff = messages.length - lastUserIdx;
    const base = messages.slice(0, cutoff);
    const lastUser = base[base.length - 1];
    if (!lastUser) return;
    send(lastUser.content, base);
  }

  return (
    <div className="mx-auto flex h-[calc(100vh-6rem)] max-w-3xl flex-col pb-20 md:pb-0">
      <div className="mb-4">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">AI Coach</p>
        <h1 className="font-display text-3xl font-semibold">Grounded in your data</h1>
      </div>

      <div className="glass flex-1 overflow-y-auto rounded-3xl p-4" aria-live="polite">
        <div className="space-y-4">
          {displayedMessages.map((m) => {
            const isThisStreaming = loading && m.id === streamingId;
            const waitingFirstToken = isThisStreaming && m.content.length === 0;
            return (
              <div
                key={m.id}
                className={`flex gap-3 ${m.role === "user" ? "flex-row-reverse" : ""}`}
              >
                <div
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${m.role === "user" ? "bg-surface-strong" : "bg-gradient-primary"}`}
                >
                  {m.role === "user" ? (
                    <User className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Bot className="h-4 w-4 text-primary-foreground" aria-hidden="true" />
                  )}
                </div>
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm ${m.role === "user" ? "bg-surface-strong" : "bg-surface/60"}`}
                >
                  {waitingFirstToken ? (
                    <div
                      role="status"
                      aria-label="AI Coach is typing"
                      className="flex items-center gap-2 py-0.5 text-muted-foreground"
                    >
                      <span className="inline-flex items-center gap-1" aria-hidden="true">
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-0.3s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:-0.15s]" />
                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary" />
                      </span>
                      <span className="text-xs">Coach is typing…</span>
                    </div>
                  ) : m.role === "assistant" ? (
                    <>
                      {m.content && <MarkdownRenderer content={m.content} />}
                      {isThisStreaming && (
                        <span
                          aria-hidden="true"
                          className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-primary align-middle"
                        />
                      )}
                    </>
                  ) : (
                    <p className="whitespace-pre-line">{m.content}</p>
                  )}

                  {(m.error || m.incomplete) && !isThisStreaming && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {m.error ?? "Response may be incomplete."}
                      </span>
                      <button
                        type="button"
                        onClick={retryLast}
                        className="inline-flex items-center gap-1 rounded-full border border-warning/40 px-2.5 py-0.5 text-[11px] font-medium hover:bg-warning/20"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" /> Retry
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
      </div>

      {messages.length === 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => send(s)}
              disabled={loading}
              className="rounded-full border border-border bg-surface/50 px-3 py-1.5 text-xs transition hover:bg-surface disabled:opacity-50"
            >
              <Sparkles className="mr-1 inline h-3 w-3 text-primary" aria-hidden="true" />
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything about your week…"
          aria-label="Message AI Coach"
          disabled={loading}
          className="flex-1 rounded-full border border-border bg-surface/60 px-5 py-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-ring disabled:opacity-60"
        />
        {loading ? (
          <button
            type="button"
            onClick={stopStreaming}
            aria-label="Stop response"
            title="Stop response"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-border bg-surface text-foreground transition hover:bg-surface-strong"
          >
            <Square className="h-4 w-4 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-primary text-primary-foreground shadow-glow disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </form>
    </div>
  );
}
