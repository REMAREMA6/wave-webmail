// Screen check for Larkfield Mail: the front end is built, opened in a real
// browser, signed in, and every main tab and Preferences tab is opened.
//
// It does not reach Gmail or the back office: /api/* is answered here with an
// empty mailbox, so no password or account is needed in CI. Sending and reading
// real mail has to be tested on the live site.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const output = path.resolve(root, "conformance/runtime-output");
await fs.rm(output, { recursive: true, force: true });
await fs.mkdir(output, { recursive: true });

const SITE = process.env.SITE_URL || "http://127.0.0.1:5175";
const PASSWORD = "screen-check";
const TOKEN = "screen-check-session";
const PREFS_TABS = ["General", "Accounts", "Signature", "Import / Export"];
const REPLIES = { me: { username: "screen.check" }, gmail: [], accounts: [], tags: [], counts: {}, mail: { messages: [], errors: [] } };

const problems = [];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => problems.push("page error: " + e.message));
  page.on("dialog", (d) => { problems.push("unexpected message: " + d.message()); d.dismiss(); });
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const name = new URL(request.url()).pathname.split("/")[2];
    if (name === "login") {
      return request.postDataJSON().password === PASSWORD
        ? route.fulfill({ json: { token: TOKEN, username: "screen.check" } })
        : route.fulfill({ status: 401, json: { error: "Wrong username or password." } });
    }
    if (request.headers()["x-session"] !== TOKEN) return route.fulfill({ status: 401, json: { error: "Sign in again." } });
    if (name === "data") return route.fulfill({ json: { value: null } });
    if (name in REPLIES) return route.fulfill({ json: REPLIES[name] });
    problems.push("unexpected request: " + request.url());
    return route.fulfill({ status: 404, json: { error: "Not found" } });
  });
  const shot = (label) => page.screenshot({ path: path.join(output, `${label}.png`), fullPage: true });

  await page.goto(SITE, { waitUntil: "networkidle" });
  const password = page.locator("input[type=password]");
  await page.getByLabel("Username").fill("screen.check");
  await password.fill("wrong");
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.getByRole("alert").filter({ hasText: "Wrong username or password." }).waitFor();
  await shot("sign-in-refused");
  await password.fill(PASSWORD);
  await page.getByRole("button", { name: "Sign In" }).click();

  const apps = page.getByRole("navigation", { name: "Applications" }).getByRole("tab");
  for (const app of ["Mail", "Contacts", "Calendar", "Tasks", "Preferences"]) {
    await apps.filter({ hasText: app }).click();
    await page.locator("#shell > *").first().waitFor();
    await page.waitForLoadState("networkidle");
    await shot(app.toLowerCase());
  }
  const prefs = page.locator(".prefs__tabs").getByRole("tab");
  for (const label of PREFS_TABS) {
    await prefs.filter({ hasText: label }).first().click();
    await page.waitForLoadState("networkidle");
    await page.getByText(/^Loading/).waitFor({ state: "hidden" });
    await shot(`prefs-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
  }
} catch (error) {
  problems.push(error.message);
} finally {
  await browser.close();
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("Signed in and opened every tab with no errors.");
