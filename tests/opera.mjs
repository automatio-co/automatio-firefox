/**
 * Works the add-on in a real Opera on an X screen of 1280x800, against a stand-in for the service.
 *     node opera/build.mjs && node tests/opera.mjs          needs opera, xdotool and the program "import"
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 8796;
const DEBUG = 9333;
const HERE = import.meta.dirname;
const OUT = join(HERE, "..", "out");
mkdirSync(OUT, { recursive: true });
const REAL = JSON.parse(readFileSync(join(HERE, "pictures.json"), "utf8"));
const calls = [];
let looks = 0;
const PAGE = `<!DOCTYPE html><html lang="en"><title>Garden notes</title><body style="font:20px/1.6 Georgia,serif;max-width:560px;margin:48px 40px 48px auto"><h1>Garden notes</h1>
<p id="p">Garlic goes into the ground in October. It needs the cold of the winter to make cloves.</p><p>Tulips go in at the same time.</p><p><a id="a" href="http://localhost:${PORT}/linked">More about garlic</a></p>`;
const ANSWERS = {
	"/me": () => ({ success: true }),
	"/tools/web_search": () => ({ data: { results: [...REAL.pages, { title: "bad", url: "javascript:alert(1)" }] } }),
	"/tools/web_read_url": () => ({ data: { content: "# More about garlic\n\nText of the page." } }),
	"/agent": () => ((looks = 0), { jobId: "job-1" }),
	"/agent/job-1": () => (looks++ ? { status: "completed", result: REAL.answer } : { status: "running" }),
};
http.createServer(async (request, response) => {
	if (!request.url.startsWith("/api/v1")) return void response.setHeader("content-type", "text/html").end(PAGE);
	response.setHeader("access-control-allow-origin", "*").setHeader("access-control-allow-headers", "authorization, content-type");
	if (request.method === "OPTIONS") return void response.writeHead(204).end();
	let text = "";
	for await (const part of request) text += part;
	const path = request.url.slice(7);
	const body = text ? JSON.parse(text) : undefined;
	calls.push({ path, body });
	const good = request.headers.authorization === "Bearer test-key";
	response.writeHead(good ? 200 : 401, { "content-type": "application/json" }).end(JSON.stringify(good ? ANSWERS[path](body) : { error: "This API key is not valid." }));
}).listen(PORT);

// The same add-on with the address of the stand-in
const copy = mkdtempSync(join(tmpdir(), "automatio-"));
cpSync(join(HERE, "..", "dist", "opera"), copy, { recursive: true });
for (const file of ["manifest.json", "panel.js"]) {
	const text = readFileSync(join(copy, file), "utf8");
	writeFileSync(join(copy, file), text.replace(/https:\/\/automatio\.ai(?=;|\/api)/g, `http://localhost:${PORT}`));
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(what, check, ms = 20_000) {
	for (const end = Date.now() + ms; ; await wait(250)) {
		const value = await Promise.resolve(check()).catch(() => undefined);
		if (value) return value;
		if (Date.now() > end) throw new Error(`waited for ${what}`);
	}
}
const picture = (name) => execFileSync("import", ["-window", "root", join(OUT, `opera-${name}.png`)]);
const hand = (...words) => execFileSync("xdotool", words.map(String));
const targets = async () => (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json();
/** Runs an expression in a page of the browser */
async function run(match, expression) {
	const target = (await targets()).find((one) => match.test(one.url));
	if (!target) throw new Error(`${match} is not open`);
	const socket = new WebSocket(target.webSocketDebuggerUrl);
	await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
	const answer = await new Promise((done) => {
		socket.onmessage = (event) => { const message = JSON.parse(event.data); if (message.id === 1) done(message); };
		socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true, awaitPromise: true, userGesture: true } }));
	});
	socket.close();
	if (answer.result.exceptionDetails) throw new Error(JSON.stringify(answer.result.exceptionDetails).slice(0, 500));
	return answer.result.result.value;
}
const PANEL = /panel\.html/;
const GARDEN = /\/garden$/;
const text = (selector) => run(PANEL, `document.querySelector(${JSON.stringify(selector)}).innerText`);
const panelOpen = async () => (await targets()).some((one) => PANEL.test(one.url));

const opera = spawn("opera", [...(process.env.OPERA_FLAGS?.split(" ") ?? []), "--disable-gpu", `--user-data-dir=${mkdtempSync(join(tmpdir(), "opera-"))}`, `--remote-debugging-port=${DEBUG}`, `--load-extension=${copy}`, "--no-first-run", "--window-size=1280,800", "--window-position=0,0", `http://localhost:${PORT}/garden`], { stdio: "ignore" });
try {
	await until("Opera", async () => (await targets()).some((one) => GARDEN.test(one.url)), 40_000);
	await wait(6000);
	hand("mousemove", 1249, 100, "click", 1); // a bar of Opera asks for something at the first start
	await wait(1000);
	picture("0-start");
	assert.equal(await panelOpen(), false);
	const click = async (selector, button) => {
		const at = await run(GARDEN, `(() => { const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [Math.round(screenX + outerWidth - innerWidth + box.x + 60), Math.round(screenY + outerHeight - innerHeight + box.y + 12)]; })()`);
		console.log(selector, "at", at);
		hand("mousemove", ...at, "click", button);
		await wait(1200);
	};
	hand("mousemove", 28, 739, "click", 1);
	await until("the sidebar", panelOpen);
	await wait(1000);
	hand("type", "wrong-key\n");
	await until("the wrong key", async () => (await text("#key-problem")) === "This API key is not valid.");
	hand("key", "ctrl+a");
	hand("type", "test-key\n");
	await until("the work page", () => run(PANEL, `!document.querySelector("#work-page").hidden`));
	await wait(500);
	hand("type", "When do I plant garlic?\n");
	await until("the answer", () => run(PANEL, `Boolean(document.querySelector("#result table"))`), 30_000);
	assert.equal(calls.filter((call) => call.path === "/agent")[0].body.goal, "When do I plant garlic?");
	picture("1-ask");
	// The menu of a page. The sidebar hides itself, so the panel opens under the toolbar button
	const popup = () => until("the pop-up", async () => (await targets()).some((one) => one.url.endsWith("panel.html#panel")));
	const POPUP = /panel\.html#panel$/;
	const sent = calls.length;
	await click("#a", 3);
	picture("2-link-menu");
	hand("key", "r");
	await popup();
	await until("the page behind the link", async () => (await run(POPUP, `document.querySelector("#result").innerText`)).includes("Text of the page."));
	assert.deepEqual(calls.slice(sent), [{ path: "/tools/web_read_url", body: { url: `http://localhost:${PORT}/linked` } }]);
	picture("3-link");
	hand("key", "Escape");
	await wait(800);
	await run(GARDEN, `getSelection().selectAllChildren(document.getElementById("p"))`);
	await click("#p", 3);
	picture("4-text-menu");
	hand("key", "a");
	await popup();
	await until("the chosen text", async () => (await run(POPUP, `document.querySelector("#with-text").innerText`)).startsWith("With the text “Garlic goes"));
	assert.equal(calls.length, sent + 1, "nothing is sent before the person asks");
	await wait(500);
	hand("type", "Is that right?\n");
	await until("the answer", () => run(POPUP, `Boolean(document.querySelector("#result table"))`), 30_000);
	assert.equal(calls.filter((call) => call.path === "/agent").at(-1).body.goal, `Is that right?\n\nThe text I selected on http://localhost:${PORT}/garden:\n\nGarlic goes into the ground in October. It needs the cold of the winter to make cloves.`);
	picture("5-text");
	hand("key", "Escape");
	await wait(800);

	// The sidebar comes back with its answer
	hand("mousemove", 28, 739, "click", 1);
	await wait(1500);
	picture("6-sidebar");
	console.log("all ok");
} catch (error) {
	picture("failed");
	throw error;
} finally {
	opera.kill();
}
process.exit(0);
