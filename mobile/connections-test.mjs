import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(6000);
const click = (text) => page.getByText(text, { exact: true }).first().click();
let key;
const created = [];
page.on("response", async (res) => {
  if (res.url().endsWith("/contacts/sync") && res.status() === 201)
    created.push((await res.json()).id);
});
try {
  await page.goto("http://127.0.0.1:3100/");
  const login = page.waitForResponse((r) => r.url().endsWith("/auth/google"));
  await click("Open demo");
  key = (await (await login).json()).accessToken;
  await page.getByLabel("Settings").click();
  await click("Gmail & WhatsApp");
  await page.getByText(/No linked account/i).waitFor();
  await click("Manage contact sync");
  await click("Load sample contacts");
  await click("Select all results");
  await click("Import or update (3)");
  await page.getByText(/3 synced/).waitFor();
  assert.equal(created.length, 3);
  await click("Sync linked contacts");
  await page.getByText(/3 synced/).waitFor();
  await click("Enable sync on app open");
  await page.getByText("Turn off auto sync").waitFor();
  await page.getByLabel("Back").click();
  await click("People");
  await page.getByText("Noor Fatima").waitFor();
  console.log(
    "PASS connection status, demo contacts, select all, import, update, automatic sync setting",
  );
} finally {
  for (const id of created)
    await page.request.delete("http://127.0.0.1:3100/v1/people/" + id, {
      headers: { Authorization: "Bearer " + key },
    });
  await browser.close();
}
