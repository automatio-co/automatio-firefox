import { execSync, spawn } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("out", { recursive: true });
cpSync("addon", "/tmp/addon", { recursive: true });
const manifest = JSON.parse(readFileSync("addon/manifest.json", "utf8"));
delete manifest.browser_specific_settings;
manifest.permissions = ["contextMenus", "storage"];
manifest.background = { service_worker: "background.js" };
delete manifest.sidebar_action.open_at_install;
writeFileSync("/tmp/addon/manifest.json", JSON.stringify(manifest));
writeFileSync("/tmp/addon/background.js", "self.look = () => ({ opr: typeof opr === 'undefined' ? null : Object.keys(opr), bar: typeof opr === 'undefined' ? null : Object.keys(opr.sidebarAction ?? {}).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(opr.sidebarAction ?? {}))), panel: Object.keys(chrome.sidePanel ?? {}), action: Object.keys(chrome.action ?? {}), browser: typeof browser, all: Object.keys(chrome) });");
const opera = spawn("opera", ["--no-sandbox", "--user-data-dir=/tmp/profile", "--remote-debugging-port=9222", "--load-extension=/tmp/addon", "--no-first-run", "--disable-gpu", "--window-size=1280,800", "--window-position=0,0", "https://example.com"], { stdio: "inherit" });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
opera.on("exit", (code, signal) => console.log("opera ended", code, signal));
for (const at of [6, 12, 20]) { await wait(6000); execSync(`import -window root out/at-${at}.png`); }
const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
console.log(targets.map((one) => [one.type, one.title, one.url]));
execSync("import -window root out/1.png");
const worker = targets.find((one) => one.type === "service_worker" && one.url.endsWith("background.js"));
if (worker) {
  const socket = new WebSocket(worker.webSocketDebuggerUrl);
  await new Promise((done) => (socket.onopen = done));
  socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: "JSON.stringify(self.look())", returnByValue: true } }));
  console.log(await new Promise((done) => (socket.onmessage = (event) => JSON.parse(event.data).id === 1 && done(event.data))));
}
execSync("xdotool mousemove 28 739 click 1");
await wait(4000);
execSync("import -window root out/panel.png");
console.log((await (await fetch("http://127.0.0.1:9222/json")).json()).filter((one) => one.url.includes("panel")));
opera.kill();
process.exit(0);
