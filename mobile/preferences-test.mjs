import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(6000);
const click = (s) => page.getByText(s, { exact: true }).first().click();
const control = (s) => page.getByLabel(s, { exact: true }).first();
const select = async (title,query,match) => {
  await control(title).click();
  await control("Search list").fill(query);
  await page.getByText(match,{exact:true}).last().click();
};
const name = "Demo " + Date.now();
let original, key, created;
async function request(path, method, body){
  const result=await page.request.fetch("http://127.0.0.1:3100/v1/"+path,{
    method, data:body, headers:{Authorization:"Bearer "+key}
  });
  assert.ok(result.ok());
  return result;
}
try {
  await page.goto("http://127.0.0.1:3100");
  const login=page.waitForResponse(r=>r.url().endsWith("/auth/google"));
  await click("Open demo");
  const auth=await (await login).json();
  original=auth.account;
  key=auth.accessToken;
  await control("Settings").click();
  for(const value of ["light","dark","light"]){
    const response=page.waitForResponse(r=>r.url().endsWith("/me") && r.request().method()==="PATCH");
    await click(value);
    assert.equal((await (await response).json()).theme,value);
    const expected=value==="dark"?"rgb(250, 249, 255)":"rgb(33, 28, 54)";
    await page.waitForFunction(c=>[...document.querySelectorAll("div")].some(d=>d.textContent==="Settings" && getComputedStyle(d).color===c),expected);
  }
  await select("Default time zone","london","Europe/London");
  await control("Back").click();
  await click("People");
  await click("+ Add person");
  await page.getByText("+92",{exact:true}).waitFor();
  await select("Country code","United Kingdom","United Kingdom  +44");
  await page.getByText("+44",{exact:true}).waitFor();
  await select("Country code","pakistan","Pakistan  +92");
  await select("Time zone","karachi","Asia/Karachi");
  await control("Full name").fill(name);
  await control("WhatsApp number").fill("0300 1234567");
  const saved=page.waitForResponse(r=>r.url().endsWith("/people")&&r.request().method()==="POST");
  await click("Save person");
  const person=await (await saved).json();
  created=person.id;
  assert.equal(person.phone,"+923001234567");
  assert.equal(person.zone,"Asia/Karachi");
  await click(name);
  await control("WhatsApp number").fill("+923001234567");
  const updated=page.waitForResponse(r=>r.request().method()==="PATCH");
  await click("Save person");
  assert.equal((await (await updated).json()).phone,person.phone);
  console.log("PASS instant theme changes, both timezone lists, country switching, local and international PK phone roundtrip");
} finally {
  if(created)await request("people/"+created,"DELETE");
  if(original)await request("me","PATCH",{theme:original.theme});
  await browser.close();
}
