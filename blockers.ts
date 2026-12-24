// Which tasks a description says to wait for, and how a finished wait reads. Pure, so the page can use it too.

export interface ClearedBlocker {
  taskKey: string;
  title: string;
  done: string[];
  canceled: string[];
}

/**
 * The task keys a description says to wait for. Only clear wording counts ("Depends on: APP-12, APP-13"): a loose
 * "after APP-12" or "once APP-12 ships" is usually background, and reading it would raise false alarms.
 */
export function blockerKeys(description: string, taskKey: string): string[] {
  const key = `${taskKey.slice(0, taskKey.lastIndexOf("-"))}-\\d+\\b`;
  const named = new RegExp(`\\b(?:depends on|blocked by|blocked on|waits? for|starts? after)\\b:?\\s*(${key}(?:\\s*(?:,\\s*and\\b|,|&|\\band\\b)\\s*${key})*)`, "gi");
  const keys = [...description.replace(/[*`]/g, "").matchAll(named)].flatMap((match) => match[1]!.match(new RegExp(key, "gi")) ?? []);
  return [...new Set(keys.map((found) => found.toUpperCase()))].filter((found) => found !== taskKey);
}

/** One reading for the page, the CLI and the doctor report. A canceled blocker delivered nothing, so the person decides. */
export function describeClearedBlocker({ taskKey, title, done, canceled }: ClearedBlocker): string {
  const reasons = [
    done.length > 0 ? `${done.join(", ")} finished` : null,
    canceled.length > 0 ? `${canceled.join(", ")} canceled, so check it still makes sense` : null,
  ].filter((reason) => reason !== null);
  return `${taskKey} (${title}): ${reasons.join("; ")}`;
}
