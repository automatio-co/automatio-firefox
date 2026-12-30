"use strict";

globalThis.browser ??= chrome; // Opera before 2026 knows only the second name

const SERVICE = "https://automatio.ai/api/v1";
const LOOK_AGAIN_MS = 3000;
const KINDS = {
  ask: { label: "Question or task", button: "Ask", empty: "Type a question first." },
  search: { label: "Search the web for", button: "Search", empty: "Type what to search for." },
  read: { label: "Address of the page", button: "Read", empty: "Type the address of a page." },
};

const el = (id) => document.getElementById(id);
let key = "";
let kind = "ask";
/** What the person chose in the menu of a page: its address and maybe the selected text */
let chosen = null;
/** Grows with every start and stop, so an answer that comes too late is dropped */
let turn = 0;

async function call(method, route, body, withKey = key) {
  let response;
  try {
    response = await fetch(SERVICE + route, {
      method,
      redirect: "error",
      credentials: "omit",
      headers: { Authorization: `Bearer ${withKey}`, ...(body && { "Content-Type": "application/json" }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach automatio.ai.");
  }
  const answer = await response.json().catch(() => ({}));
  if (response.ok) return answer;
  throw new Error([answer.error || `The service answered ${response.status}.`, answer.remedy?.action].filter(Boolean).join(" "));
}

function showKeyPage(show) {
  el("key-page").hidden = !show;
  el("work-page").hidden = show;
  el("key-back").hidden = el("key-forget").hidden = !key;
  el("key").value = "";
  el("key-problem").textContent = "";
  el(show ? "key" : "text").focus();
}

async function saveKey(event) {
  event.preventDefault();
  const typed = el("key").value.trim();
  el("key-problem").textContent = "";
  if (!typed) return void (el("key-problem").textContent = "Paste your key first.");
  try {
    await call("GET", "/me", undefined, typed);
    key = typed;
    await browser.storage.local.set({ key });
    showKeyPage(false);
  } catch (error) {
    el("key-problem").textContent = error.message;
  }
}

async function forgetKey() {
  key = "";
  stop();
  await browser.storage.local.clear();
  showKeyPage(true);
}

function showChosen() {
  el("with").hidden = !chosen || kind !== "ask";
  if (!chosen) return;
  el("with-text").textContent = chosen.selection ? `With the text “${chosen.selection.replace(/\s+/g, " ").trim()}”` : `About ${chosen.page}`;
  el("with").title = chosen.selection ? `${chosen.selection}\n\n${chosen.page}` : chosen.page;
}

function showKind(next) {
  kind = next;
  document.querySelector(`input[value="${kind}"]`).checked = true;
  el("text-label").textContent = KINDS[kind].label;
  el("run").textContent = KINDS[kind].button;
  showChosen();
}

function busy(state) {
  el("run").disabled = Boolean(state);
  el("stop").hidden = !state;
  el("state").textContent = state;
}

function showResult(nodes, note = "") {
  busy("");
  el("result").replaceChildren(nodes);
  el("state").textContent = note;
  el("result-page").hidden = false;
}

function foundPages(pages) {
  const list = document.createDocumentFragment();
  for (const page of pages) {
    if (!/^https?:\/\//i.test(page.url)) continue;
    const item = document.createElement("div");
    item.className = "found";
    const link = document.createElement("a");
    link.href = page.url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = page.title || page.url;
    const text = document.createElement("p");
    text.textContent = page.description || "";
    const read = document.createElement("button");
    read.type = "button";
    read.textContent = "Read here";
    read.addEventListener("click", () => {
      showKind("read");
      el("text").value = page.url;
      run();
    });
    item.append(link, text, read);
    list.append(item);
  }
  return list;
}

function showTask(task) {
  browser.storage.local.remove("task");
  if (task.status === "awaiting_input") throw new Error("The agent has a question for you. Answer it in your chats at automatio.ai.");
  if (task.status !== "completed") throw new Error(task.error || `The task ${task.status}.`);
  if (task.resultWithheld) throw new Error("The answer uses private data. Read it in your chats at automatio.ai.");
  showResult(window.markdownToNodes(task.result || ""), task.stoppedEarly ? "The agent stopped before it was finished." : "An AI agent can be wrong. Check what matters.");
}

/** Looks at a task until it ends or the person stops waiting */
async function follow(id, mine) {
  busy("The agent is working. You can go on browsing.");
  while (mine === turn) {
    const task = await call("GET", `/agent/${encodeURIComponent(id)}`);
    if (mine !== turn) return;
    if (task.status !== "running") return showTask(task);
    await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS));
  }
}

function goalOf(text) {
  if (!chosen) return text;
  const about = chosen.selection ? `\n\nThe text I selected on ${chosen.page}:\n\n${chosen.selection}` : `\n\nIt is about this page: ${chosen.page}`;
  return text + about;
}

async function start(text, mine) {
  if (kind === "search") {
    busy("Searching");
    const answer = await call("POST", "/tools/web_search", { query: text });
    if (mine !== turn) return;
    showResult(foundPages(answer.data.results), answer.data.results.length ? "" : "Nothing found.");
  } else if (kind === "read") {
    busy("Reading the page");
    const answer = await call("POST", "/tools/web_read_url", { url: text.includes("://") ? text : `https://${text}` });
    if (mine === turn) showResult(window.markdownToNodes(answer.data.content));
  } else {
    busy("Starting");
    const { jobId } = await call("POST", "/agent", { goal: goalOf(text), idempotencyKey: `sidebar-${crypto.randomUUID()}` });
    await browser.storage.local.set({ task: jobId });
    await follow(jobId, mine);
  }
}

async function attempt(work) {
  const mine = ++turn;
  el("problem").textContent = "";
  el("result-page").hidden = true;
  try {
    await work(mine);
  } catch (error) {
    if (mine !== turn) return;
    busy("");
    el("problem").textContent = error.message;
  }
}

function run() {
  const text = el("text").value.trim();
  if (!text) return void (el("problem").textContent = KINDS[kind].empty);
  attempt((mine) => start(text, mine));
}

async function stop() {
  turn++;
  busy("");
  const { task } = await browser.storage.local.get("task");
  await browser.storage.local.remove("task");
  if (task) el("state").textContent = "The agent goes on. You find its answer in your chats at automatio.ai.";
}

async function copy() {
  const box = el("result");
  await navigator.clipboard.write([new ClipboardItem({
    "text/plain": new Blob([box.innerText], { type: "text/plain" }),
    "text/html": new Blob([box.innerHTML], { type: "text/html" }),
  })]);
  el("copy").textContent = "Copied";
  setTimeout(() => (el("copy").textContent = "Copy"), 1500);
}

/** Takes what the person chose in the menu of a page, one time. A panel nobody sees leaves it to the next one */
async function takeChosen() {
  if (document.hidden) return;
  const { chosen: next } = await browser.storage.session.get("chosen");
  if (!next) return;
  await browser.storage.session.remove("chosen");
  if (next.kind === "read") {
    showKind("read");
    el("text").value = next.text;
    if (key) run();
    return;
  }
  chosen = next;
  if (kind !== "ask") el("text").value = "";
  showKind("ask");
  el("text").focus();
}

el("key-page").addEventListener("submit", saveKey);
el("key-back").addEventListener("click", () => showKeyPage(false));
el("key-forget").addEventListener("click", forgetKey);
el("change-key").addEventListener("click", () => showKeyPage(true));
el("run").addEventListener("click", run);
el("stop").addEventListener("click", stop);
el("copy").addEventListener("click", copy);
el("with-remove").addEventListener("click", () => {
  chosen = null;
  showChosen();
});
el("kinds").addEventListener("change", (event) => showKind(event.target.value));
el("text").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (!el("run").disabled) run();
});
document.addEventListener("visibilitychange", takeChosen);
browser.storage.session.onChanged.addListener((changes) => {
  if (changes.chosen?.newValue) takeChosen();
});

async function open() {
  const stored = await browser.storage.local.get(["key", "task"]);
  key = stored.key || "";
  showKind("ask");
  showKeyPage(!key);
  if (key && stored.task) attempt((mine) => follow(stored.task, mine));
  await takeChosen();
}

open();
