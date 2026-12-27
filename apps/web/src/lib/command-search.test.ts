import { expect, test } from "bun:test";
import { destinations, settingsTabs } from "../navigation.tsx";
import { searchCommands, type Searchable } from "./command-search.ts";

const menu = destinations({ machine: true, capy: null });
const first = (query: string) => searchCommands(menu, query)[0]?.place;

test("different ways of asking to sign in lead to agents, unless a specific service matches", () => {
  for (const query of ["harness sign-in", "ADE SIGN IN", "some other tool login", "How do I sign in?", "log me in", "Claude auth"]) {
    expect(first(query)).toEqual({ view: "accounts", tab: "agents" });
  }
  expect(first("sign in to GitHub")).toEqual({ view: "accounts", tab: "github" });
  expect(first("provider login")).toEqual({ view: "accounts", tab: "provider" });
});

test("visible labels outrank related tabs and synonyms, including a misspelling", () => {
  expect(first("skills")).toEqual({ view: "skills" });
  expect(first("skils")).toEqual({ view: "skills" });
  expect(first("machine")).toEqual({ view: "skills", tab: "machine" });
  expect(first("open local skills")).toEqual({ view: "skills", tab: "machine" });
  expect(first("VMs")).toEqual({ view: "canvas" });
  expect(first("VM settings")).toEqual({ view: "settings", tab: "vms" });
  expect(first("budget")).toEqual({ view: "usage", tab: "costs" });
  expect(first("no such destination")).toBeUndefined();
});

test("every settings tab is reachable by name or by its contents", () => {
  for (const tab of settingsTabs) {
    expect(first(`settings ${tab.label}`)).toEqual({ view: "settings", tab: tab.id });
  }
  expect(first("environment variables")).toEqual({ view: "settings", tab: "env" });
  expect(first("pair a device")).toEqual({ view: "settings", tab: "devices" });
  expect(first("cloudflare tunnel")).toEqual({ view: "settings", tab: "addresses" });
});

test("only available tabs appear in the menu", () => {
  const hidden = destinations({ machine: false, capy: null }).map((entry) => entry.place.tab);
  expect(hidden).not.toContain("machine");
  expect(hidden).not.toContain("capy");
});

test("VM titles beat session keywords and equal matches retain the original VM order", () => {
  const vms = [
    { label: "backend", keywords: "vm-1 Boat Deploy store front" },
    { label: "store-front", keywords: "vm-2 Boat" },
  ];
  expect(searchCommands(vms, "store front")[0]).toBe(vms[1]!);
  expect(searchCommands(vms, "boat deploy")[0]).toBe(vms[0]!);
  expect(searchCommands(vms, "Boat")).toEqual(vms);
});

test("contextual shortcuts appear for an action, not just a matching VM or provider", () => {
  const commands = [
    { label: "api-server", keywords: "instabox" },
    { label: "Wake api-server", action: "wake", keywords: "resume instabox" },
    { label: "Logs for api-server", action: "logs", keywords: "instabox" },
    { label: "New VM on Instabox", action: "new", keywords: "create launch provision" },
  ] satisfies Searchable[];
  for (const query of ["", "api-server", "instabox"]) {
    expect(searchCommands(commands, query)).toEqual([commands[0]!]);
  }
  for (const query of ["wake api-server", "wake up api server", "resume api-server"]) {
    expect(searchCommands(commands, query)[0]?.action).toBe("wake");
  }
  expect(searchCommands(commands, "logs api-server")[0]?.action).toBe("logs");
  expect(searchCommands(commands, "new vm on Instabox")[0]?.action).toBe("new");
  expect(searchCommands(commands, "create a virtual machine on Instabox")[0]?.action).toBe("new");
});

test("logs for a named VM beat logs for a session that mentions it", () => {
  const commands = [
    { label: "Logs for docs", action: "logs", keywords: "fix api-server" },
    { label: "Logs for api-server", action: "logs", keywords: "" },
  ] satisfies Searchable[];
  expect(searchCommands(commands, "logs api-server")[0]).toBe(commands[1]!);
  expect(searchCommands([...commands, ...menu], "show logs")[0]?.label).toBe("Logs");
});

test("an exact VM name beats a shared prefix even when the menu shows a repository title", () => {
  const commands = [
    { label: "vm-abc123-old", keywords: "" },
    { label: "backend", alias: "vm-abc123", keywords: "" },
    { label: "Wake vm-abc123-old", action: "wake", keywords: "resume" },
    { label: "Wake backend", alias: "Wake vm-abc123", action: "wake", keywords: "resume" },
    { label: "Logs for vm-abc123-old", action: "logs", keywords: "" },
    { label: "Logs for backend", alias: "Logs for vm-abc123", action: "logs", keywords: "" },
  ] satisfies Searchable[];
  const top = (query: string) => searchCommands(commands, query)[0]?.label;
  expect(top("vm-abc123")).toBe("backend");
  expect(top("open vm-abc123")).toBe("backend");
  expect(top("wake vm-abc123")).toBe("Wake backend");
  expect(top("please wake vm-abc123")).toBe("Wake backend");
  expect(top("resume vm-abc123")).toBe("Wake backend");
  expect(top("logs vm-abc123")).toBe("Logs for backend");
  expect(top("show logs vm-abc123")).toBe("Logs for backend");
});

test("VM names can be abbreviated even when a repository title is displayed", () => {
  const vm = { label: "backend", alias: "vm-abc123", keywords: "" };
  expect(searchCommands([vm], "vmabc123")).toEqual([vm]);
});
