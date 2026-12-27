import { defaultFilter } from "cmdk";

export interface Searchable {
  label: string;
  /** The same command using the VM's own name when its title is a repository. */
  alias?: string;
  /** Connect a VM's navigation row to its wake action, if available. */
  vmId?: string;
  keywords: string;
  /** Only show these shortcuts when the query asks for that action. */
  action?: "wake" | "logs" | "new";
}

function literalWords(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function normalize(text: string) {
  return literalWords(text)
    .replace(/\b(?:log|sign)(?: me)? ?in(?:s|to)?\b/g, "signin")
    .replace(/\bvirtual machines?\b/g, "vm");
}

const filler = /^(go|open|show|find|take|where|how|do|can|i|me|my|to|the|a|an|please|in|on|for)$/;

function matchesVm({ vmId, action, label, alias }: Searchable, names: Set<string>) {
  return vmId && !action && [label, alias, vmId].some((value) => value && names.has(literalWords(value)));
}

/** Rank visible names above synonyms. Keep the original order (including VM priority) within a tie. */
export function searchCommands<T extends Searchable>(items: T[], search: string) {
  const query = normalize(search);
  if (!query) return items.filter((item) => !item.action);
  const words = query.split(" ").filter((word) => !filler.test(word));
  const phrase = words.join(" ") || query;
  // Only a leading wake verb can start a VM. After "open", even "my" or "wake" can be the whole name.
  const tokens = search.trim().toLowerCase().split(/\s+/);
  const prefix = tokens.map(literalWords);
  const start = prefix.findIndex((word) => word && !/^(please|can|could|would|you|i)$/.test(word));
  const verb = prefix[start];
  const argument = tokens.slice(start + 1).join(" ");
  const instruction = verb ? `${verb} ${argument}`.trim() : query;
  const command = instruction.replace(/^(?:open|show(?: me)?|go to|take me to|find) /, "");
  const exactNames = new Set([literalWords(search), literalWords(command)]);
  const destination = normalize(command) || phrase;
  const actionPhrase = normalize(command.replace(/^logs? (?:for )?/, "logs for "));

  const requested = {
    wake: verb === "wake" || verb === "resume",
    logs: words.includes("logs") || words.includes("log"),
    new: words.some((word) => /^(new|create|launch|provision)$/.test(word)),
  };

  // Resolve the name against all VMs before considering which ones can wake. An unavailable
  // or ambiguous target should open its details, never start another VM with a similar name.
  const namedWake = requested.wake && argument !== "";
  const wakeName = namedWake ? literalWords(verb === "wake" ? argument.replace(/^up /, "") : argument) : "";
  if (namedWake) {
    // A VM can itself be named "wake api". Typing its name should only open its details.
    const exact = items.filter((item) => matchesVm(item, exactNames));
    if (exact.length) return exact;
    if (!wakeName) return [];
    // "wake up api" can name either "api" or "up api". Keep both interpretations until we know the target is unique.
    const names = new Set([wakeName, literalWords(argument)]);
    const matches = items.filter((item) => matchesVm(item, names));
    if (matches.length > 1) return matches;
    const vm = matches[0];
    if (vm) return [items.find((item) => item.action === "wake" && item.vmId === vm.vmId) ?? vm];
  }

  function score(item: T) {
    if (matchesVm(item, exactNames)) return 2;
    const { label, alias, keywords, action, vmId } = item;
    if (action && !requested[action]) return 0;
    // Bare "wake" lists choices. Never use synonyms or fuzzy matching to start a VM.
    if (action === "wake") {
      if (!namedWake) return 0.96;
      return [label, alias].some((value) => value && literalWords(value) === `wake ${wakeName}`) ? 1 : 0;
    }
    const title = normalize(label);
    const alternate = alias && normalize(alias);
    if (title === query) return 1;
    if (alternate === query) return 0.99;
    const target = action ? actionPhrase : vmId && wakeName ? wakeName : destination;
    if (title === target) return 0.98;
    if (alternate === target) return 0.97;
    if (!action && title === phrase) return 0.96;
    if (title.startsWith(target)) return 0.95;
    if (title.includes(target) || (!action && title.includes(phrase))) return 0.9;

    // A tab, its parent and its aliases can appear in any order.
    const terms = normalize(`${label} ${alias ?? ""} ${keywords}`);
    if (words.length && words.every((word) => terms.includes(word))) return 0.8;

    // An unfamiliar harness name should still find the sign-in page.
    if (words.includes("signin") && title.includes("signin")) return 0.7;

    // Keep cmdk's typo and abbreviation matching, without matching stray letters across unrelated aliases.
    const fuzzy = Math.max(defaultFilter(title, target), alternate ? defaultFilter(alternate, target) : 0);
    return fuzzy >= 0.08 ? fuzzy * 0.6 : 0;
  }

  return items
    .map((item) => ({ item, score: score(item) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}
