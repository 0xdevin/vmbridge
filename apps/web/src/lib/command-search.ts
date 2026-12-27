import { defaultFilter } from "cmdk";

export interface Searchable {
  label: string;
  /** The same command using the VM's own name when its title is a repository. */
  alias?: string;
  keywords: string;
  /** Only show these shortcuts when the query asks for that action. */
  action?: "wake" | "logs" | "new";
}

function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\b(?:log|sign)(?: me)? ?in(?:s|to)?\b/g, "signin")
    .replace(/\bvirtual machines?\b/g, "vm")
    .replace(/\bwake up\b/g, "wake");
}

const filler = /^(go|open|show|find|take|where|how|do|can|i|me|my|to|the|a|an|please|in|on|for)$/;

/** Rank visible names above synonyms. Keep the original order (including VM priority) within a tie. */
export function searchCommands<T extends Searchable>(items: T[], search: string) {
  const query = normalize(search);
  if (!query) return items.filter((item) => !item.action);
  const words = query.split(" ").filter((word) => !filler.test(word));
  const phrase = words.join(" ") || query;
  const actionQuery = query.replace(/^resume\b/, "wake").replace(/^logs? (?:for )?/, "logs for ");

  const requested = {
    wake: words[0] === "wake" || words[0] === "resume",
    logs: words.includes("logs") || words.includes("log"),
    new: words.some((word) => /^(new|create|launch|provision)$/.test(word)),
  };

  function score({ label, alias, keywords, action }: T) {
    if (action && !requested[action]) return 0;
    const title = normalize(label);
    const exact = action ? actionQuery : query;
    if (title === exact) return 1;
    if (alias && normalize(alias) === exact) return 0.99;
    // "Show logs" opens Logs. "Logs api-server" prefers "Logs for api-server".
    if (
      title === phrase ||
      (action &&
        title
          .split(" ")
          .filter((word) => !filler.test(word))
          .join(" ") === phrase)
    )
      return 0.98;
    if (title.startsWith(phrase)) return 0.95;
    if (title.includes(phrase)) return 0.9;

    // A tab, its parent and its aliases can appear in any order.
    const terms = normalize(`${label} ${alias ?? ""} ${keywords}`);
    if (words.length && words.every((word) => terms.includes(word))) return 0.8;

    // An unfamiliar harness name should still find the sign-in page.
    if (words.includes("signin") && title.includes("signin")) return 0.7;

    // Keep cmdk's typo and abbreviation matching, without matching stray letters across unrelated aliases.
    const fuzzy = defaultFilter(title, phrase);
    return fuzzy >= 0.08 ? fuzzy * 0.6 : 0;
  }

  return items
    .map((item) => ({ item, score: score(item) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}
