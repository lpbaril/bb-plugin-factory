// Which working agents have gone quiet, and how that reads. Pure, so the page can use it too.

export interface QuietAgent {
  threadId: string;
  /** Null for the Lead, which works on no single task. */
  taskKey: string | null;
  role: string;
  /** Silent: it should be working but nothing has happened. Waiting: it asked the person something. */
  state: "silent" | "waiting";
  /** When its last event came, or when it asked. */
  since: string;
  /** The last thing it did, or the question it asked. */
  last: string;
}

/**
 * How long a working agent may show nothing before it counts as silent. Long turns are normal, long silences aren't:
 * healthy turns ran for a day without a gap over 45 minutes, while every hung one was silent for at least 4 hours.
 */
export const SILENCE_LIMIT_MS = 2 * 60 * 60 * 1000;

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields => (typeof value === "object" && value !== null ? (value as Fields) : {});
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.replace(/\s+/g, " ").trim() : null);
const cut = (value: string): string => (value.length > 80 ? `${value.slice(0, 79)}…` : value);

type AgentEvent = { type: string; data: unknown };

/** The last thing an agent did, from its latest events, newest first. Bookkeeping such as token counts is passed over. */
export function lastAction(events: AgentEvent[]): string {
  for (const event of events) {
    const action = actionOf(event);
    if (action !== null) return action;
  }
  return events[0] === undefined ? "no event" : `last event: ${events[0].type}`;
}

/** What one event says the agent did, or null when it says nothing. Data varies by provider, so nothing in it is trusted. */
function actionOf(event: AgentEvent): string | null {
  const data = fields(event.data);
  if (event.type === "client/turn/requested") return "its turn was requested but never started";
  if (event.type === "turn/started") return "its turn started, then nothing";
  // Codex reports its own sleep only in the raw event.
  const raw = fields(fields(fields(data.rawEvent).params).item);
  if (raw.type === "sleep") {
    if (data.rawType === "item/completed") return "finished sleeping";
    return typeof raw.durationMs === "number" ? `went to sleep for ${duration(raw.durationMs)}` : "went to sleep";
  }
  // Text and command output arrive in pieces, each its own event.
  if (event.type.startsWith("item/reasoning/")) return "was thinking";
  if (event.type.startsWith("item/agentMessage/")) return "was writing a message";
  if (event.type.startsWith("item/commandExecution/")) return "was running a command";
  if (event.type !== "item/started" && event.type !== "item/completed") return null;
  const item = fields(data.item);
  if (item.type === "agentMessage") return event.type === "item/started" ? "was writing a message" : "wrote a message";
  if (item.type === "reasoning") return "was thinking";
  const shown = fields(item.presentation);
  const label = text(fields(shown.label)[event.type === "item/started" ? "pending" : "completed"]) ?? text(item.type) ?? "worked";
  const detail = text(shown.title) ?? text(item.command) ?? text(item.description) ?? text(item.tool);
  return detail === null ? label : `${label}: ${cut(detail)}`;
}

/** The question in a bb "interaction" event, or null when it is already answered. */
export function openQuestion(event: { data: unknown }): string | null {
  const interaction = fields(fields(event.data).interaction);
  if (interaction.status !== "pending") return null;
  return cut(text(fields(interaction.payload).title) ?? "a question");
}

function duration(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`;
}

/** Names one silence or one question, so hiding it doesn't hide the agent's next one. */
export function quietKey({ threadId, state, since }: QuietAgent): string {
  return `${threadId}:${state}:${since}`;
}

/** One reading for the page, the CLI and the doctor report. `now` is when the reading was taken. */
export function describeQuietAgent({ taskKey, role, state, since, last }: QuietAgent, now: string | number): string {
  const who = taskKey === null ? role : `${taskKey} ${role}`;
  const length = duration(new Date(now).getTime() - new Date(since).getTime());
  return state === "waiting" ? `${who}: asked ${length} ago (${last})` : `${who}: no sign of life for ${length} (${last})`;
}
