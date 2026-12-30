/**
 * Works the add-on in a real Firefox: the menu entries, the sidebar and the panel, against a stand-in for the service.
 *     node tests/firefox.mjs          needs Firefox and, for the pictures of the whole window, the program "import"
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Builder, By, Key, until } from "selenium-webdriver";
import firefox from "selenium-webdriver/firefox.js";

const PORT = 8796;
const HERE = new URL(".", import.meta.url).pathname;
const OUT = join(HERE, "..", "out");
mkdirSync(OUT, { recursive: true });
const REAL = JSON.parse(readFileSync(join(HERE, "pictures.json"), "utf8"));
const calls = [];
let looks = 0;

const PAGE = `<!DOCTYPE html><title>Garden notes</title><body style="font:20px/1.6 Georgia,serif;max-width:620px;margin:48px auto"><h1>Garden notes</h1>
<p id="p">Garlic goes into the ground in October. It needs the cold of the winter to make cloves.</p><p>Tulips go in at the same time.</p><p><a id="a" href="http://localhost:${PORT}/linked">More about garlic</a></p>`;
const ANSWERS = {
	"/me": () => ({ success: true }),
	"/tools/web_search": () => ({ data: { results: [...REAL.pages, { title: "bad", url: "javascript:alert(1)" }] } }),
	"/tools/web_read_url": (body) => (body.url.includes("missing") ? [422, { error: "This page does not open." }] : { data: { content: "# A page\n\nText of the page with <img src=x onerror=alert(1)>." } }),
	"/agent": () => ((looks = 0), [202, { jobId: "job-1" }]),
	"/agent/job-1": () => (looks++ ? { status: "completed", result: REAL.answer } : { status: "running" }),
};
const server = http.createServer(async (request, response) => {
	if (!request.url.startsWith("/api/v1")) return void response.setHeader("content-type", "text/html").end(PAGE);
	response.setHeader("access-control-allow-origin", "*").setHeader("access-control-allow-headers", "authorization, content-type");
	if (request.method === "OPTIONS") return void response.writeHead(204).end();
	let text = "";
	for await (const part of request) text += part;
	const path = request.url.slice(7);
	const body = text ? JSON.parse(text) : undefined;
	calls.push({ method: request.method, path, body });
	let answer = request.headers.authorization === "Bearer test-key" ? (ANSWERS[path]?.(body) ?? [404, { error: "Not found." }]) : [401, { error: "This API key is not valid." }];
	if (!Array.isArray(answer)) answer = [200, answer];
	response.writeHead(answer[0], { "content-type": "application/json" }).end(JSON.stringify(answer[1]));
}).listen(PORT);

// The same add-on with the address of the stand-in
const copy = mkdtempSync(join(tmpdir(), "automatio-"));
cpSync(join(HERE, "..", "addon"), copy, { recursive: true });
for (const file of ["manifest.json", "panel.js"]) {
	const text = readFileSync(join(copy, file), "utf8");
	writeFileSync(join(copy, file), text.replace(/https:\/\/automatio\.ai(?=;|\/api)/g, `http://localhost:${PORT}`));
}

const UUID = "3d9c2b52-6a0e-4a53-9f0b-0c6f0e1f7a11";
const options = new firefox.Options()
	.setPreference("extensions.webextensions.uuids", JSON.stringify({ "sidebar@automatio.ai": UUID }))
	.setPreference("browser.shell.checkDefaultBrowser", false)
	.setPreference("dom.events.testing.asyncClipboard", true);
if (process.env.FIREFOX) options.setBinary(process.env.FIREFOX);
const driver = await new Builder().forBrowser("firefox").setFirefoxOptions(options)
	.setFirefoxService(new firefox.ServiceBuilder(process.env.GECKODRIVER).addArguments("--allow-system-access")).build();
const find = (selector) => driver.findElement(By.css(selector));
const visible = async (selector, ms = 20_000) => { const node = await driver.wait(until.elementLocated(By.css(selector)), ms); await driver.wait(until.elementIsVisible(node), ms); return node; };
const picture = (name) => { try { execFileSync("import", ["-window", "root", join(OUT, `${name}.png`)]); } catch (error) { console.log("no picture:", error.message); } };
const wait = (what, check, ms = 20_000) => driver.wait(check, ms, what);

async function type(text) {
	const field = await visible("#text");
	await field.clear();
	await field.sendKeys(text);
}
const pick = async (kind) => (await find(`input[value="${kind}"]`)).click();

/** Opens the menu of an element with the right mouse button and chooses an entry, as a person does */
async function choose(node, label) {
	await driver.actions().contextClick(node).perform();
	await driver.setContext(firefox.Context.CHROME);
	const found = await driver.executeAsyncScript(`
		const [label, done] = arguments, menu = document.getElementById("contentAreaContextMenu");
		const go = () => {
			const item = [...menu.querySelectorAll("menuitem")].find((entry) => entry.label === label && !entry.hidden);
			if (!item) return done([...menu.querySelectorAll("menuitem, menu")].filter((entry) => !entry.hidden).map((entry) => entry.label).join(" | "));
			menu.activateItem(item);
			done("");
		};
		if (menu.state === "open") go(); else menu.addEventListener("popupshown", go, { once: true });`, label);
	await driver.setContext(firefox.Context.CONTENT);
	assert.equal(found, "", `"${label}" is in the menu`);
}
async function sidebar() {
	await driver.setContext(firefox.Context.CHROME);
	const state = await driver.executeScript("return SidebarController.isOpen ? SidebarController.currentID : ''");
	await driver.setContext(firefox.Context.CONTENT);
	return state;
}

try {
	await driver.manage().window().setRect({ x: 0, y: 0, width: 1280, height: 800 });
	await driver.installAddon(copy, true);
	const panel = `moz-extension://${UUID}/panel.html`;
	await driver.get(panel);

	// The key
	await (await visible("#key")).sendKeys("wrong-key", Key.ENTER);
	await wait("the wrong key", async () => (await find("#key-problem").getText()) === "This API key is not valid.");
	await find("#key").clear();
	await find("#key").sendKeys("test-key", Key.ENTER);
	await visible("#work-page");

	// Ask
	await type("When do I plant garlic?");
	await find("#text").sendKeys(Key.ENTER);
	await wait("the working note", async () => (await find("#state").getText()).includes("You can go on browsing"));
	await visible("#result table", 30_000);
	assert.equal(calls.filter((call) => call.path === "/agent")[0].body.goal, "When do I plant garlic?");
	await find("#copy").click();
	await wait("the copy", async () => (await find("#copy").getText()) === "Copied");
	assert.match(await driver.executeScript("return navigator.clipboard.readText()"), /Tomatoes/);

	// An answer that comes while the panel is closed
	await type("Second question");
	await find("#run").click();
	await wait("the task", async () => (await find("#state").getText()).includes("working"));
	await driver.navigate().refresh();
	await visible("#result table", 30_000);
	assert.equal(calls.filter((call) => call.path === "/agent").length, 2, "it was not asked again");

	// Search, and read one of the pages
	await pick("search");
	await type("planting calendar");
	await find("#run").click();
	await visible(".found");
	assert.equal((await driver.findElements(By.css(".found"))).length, 3, "a javascript address is not shown");
	await find(".found button").click();
	await wait("the page", async () => (await find("#result").getText()).includes("Text of the page with <img"));
	assert.equal((await driver.findElements(By.css("#result img"))).length, 0);
	assert.equal(calls.at(-1).body.url, REAL.pages[0].url);
	await type("missing.example");
	await find("#run").click();
	await wait("the problem", async () => (await find("#problem").getText()) === "This page does not open.");
	assert.equal(calls.at(-1).body.url, "https://missing.example");

	// The menu of a page, with the real sidebar
	const before = calls.length;
	await driver.get(`http://localhost:${PORT}/garden`);
	assert.equal(await sidebar(), "", "the sidebar is closed at the start");
	assert.equal(calls.length, before, "a visit sends nothing");
	await choose(await find("#a"), "Read this link in Automatio");
	await wait("the sidebar", async () => (await sidebar()).includes("automatio"));
	await wait("the read", async () => calls.length === before + 1);
	assert.equal(calls.at(-1).path, "/tools/web_read_url");
	assert.equal(calls.at(-1).body.url, `http://localhost:${PORT}/linked`);
	await driver.sleep(1500);
	picture("1-link");
	await driver.executeScript("getSelection().selectAllChildren(document.getElementById('p'))");
	const sent = calls.length;
	await choose(await find("#p"), "Ask Automatio about this text");
	await driver.sleep(1500);
	picture("2-selection");
	assert.equal(calls.length, sent, "nothing is sent before the person asks");

	// What was chosen goes with the question: looked at in a tab, where the driver can read the panel
	await driver.setContext(firefox.Context.CHROME);
	await driver.executeScript("SidebarController.hide()");
	await driver.setContext(firefox.Context.CONTENT);
	await driver.get(panel);
	await visible("#work-page");
	await pick("read");
	await type("example.com");
	await driver.executeScript(`return browser.storage.session.set({ chosen: { kind: "ask", page: "https://example.com/garden", selection: "Garlic goes into the ground in October.", at: 1 } })`);
	await visible("#with");
	assert.equal(await find("#text").getAttribute("value"), "", "an address is not left as the question");
	await type("Is that right?");
	await find("#run").click();
	await visible("#result table", 30_000);
	assert.equal(calls.filter((call) => call.path === "/agent").at(-1).body.goal, "Is that right?\n\nThe text I selected on https://example.com/garden:\n\nGarlic goes into the ground in October.");
	await find("#with-remove").click();
	assert.equal(await find("#with").isDisplayed(), false);
	await type("Alone");
	await find("#run").click();
	await wait("the last question", async () => calls.filter((call) => call.path === "/agent").at(-1).body.goal === "Alone");

	// The pictures of the store: an answer next to the page it is about, and the pages of a search
	for (const dark of [false, true]) {
		await driver.setContext(firefox.Context.CHROME);
		await driver.executeScript(`Services.prefs.setIntPref("layout.css.prefers-color-scheme.content-override", arguments[0] ? 0 : 1); Services.prefs.setIntPref("ui.systemUsesDarkTheme", arguments[0] ? 1 : 0); document.documentElement.removeAttribute("remotecontrol"); SidebarController.hide();`, dark);
		await driver.setContext(firefox.Context.CONTENT);
		await driver.get(panel);
		await visible("#work-page");
		await driver.executeScript(`return browser.storage.local.set({ task: "job-1" })`);
		await driver.get(`http://localhost:${PORT}/garden`);
		await driver.executeScript("getSelection().selectAllChildren(document.getElementById('p'))");
		await choose(await find("#p"), "Ask Automatio about this text");
		await driver.sleep(5000);
		picture(dark ? "4-dark" : "3-light");
	}
	await driver.get(panel);
	await visible("#work-page");

	// Delete the key
	await find("#change-key").click();
	await find("#key-forget").click();
	await wait("no key", async () => Object.keys(await driver.executeScript("return browser.storage.local.get()")).length === 0);
	console.log("all ok,", calls.length, "calls");
} catch (error) {
	picture("failed");
	writeFileSync(join(OUT, "failed-tab.png"), await driver.takeScreenshot().catch(() => ""), "base64");
	throw error;
} finally {
	await driver.quit();
	server.close();
}
