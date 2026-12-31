import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(5500);
const errors = [];
const name = "Smoke " + Date.now();
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message.slice(0, 200));
});
const click = (text) => page.getByText(text, { exact: true }).first().click();
const field = (label, v) =>
  page.getByLabel(label, { exact: true }).first().fill(v);
try {
  await page.goto("http://127.0.0.1:3100");
  await click("Open demo");
  await page.getByText("Coming up").waitFor();
  await page.screenshot({ path: ".cache/home.png" });
  await click("People");
  await click("+ Add person");
  await field("Full name", name);
  await field("Email", "smoke" + Date.now() + "@example.invalid");
  const now=new Date(Date.now()+5*3600000);
  await field("Day", String(now.getUTCDate()));
  await field("Month", String(now.getUTCMonth()+1));
  await click("Save person");
  await click(name);
  await click("+ Assign");
  await click("Birthday");
  await click("Review recipients");
  await click("Save assignments");
  await page.getByText(/Assignments saved/).waitFor();
  await click(name);
  await click("Preview wish");
  await click("Generate preview");
  await page.getByText(new RegExp(name)).first().waitFor();
  await page.getByLabel("Back").click();
  await click("Home");
  await click("Run demo scheduler");
  await page.getByText(/mock attempts/).waitFor();
  await click("History");
  await page.getByText(name,{exact:true}).waitFor();
  await page.getByText(/Email · accepted/).first().waitFor();
  await click("People");
  await click(name);
  await click("Delete with wish history");
  await click("Confirm permanent deletion");
  await page.getByText(/Removed/).waitFor();
  await click("Events");
  await page.getByText("Calendar", { exact: true }).waitFor();
  await click("Messages");
  await click("English");
  await click("History");
  await page.getByText("Wish history").waitFor();
  await page.getByLabel("Settings", { exact: true }).click();
  await click("dark");
  await click("Save settings");
  await page.getByText(/Preferences saved/).waitFor();
  await page.getByLabel("Settings", { exact: true }).click();
  await click("system");
  await click("Save settings");
  await page.getByText(/Preferences saved/).waitFor();
  if (errors.length) throw Error(errors.join(","));
  console.log(
    "PASS login, dashboard, contact CRUD, assignment, preview, calendar, library, history and theme",
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(-450));
  throw e;
} finally {
  await browser.close();
}

