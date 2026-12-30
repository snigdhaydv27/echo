import { expect, test } from "@playwright/test";

test.use({ channel: "chrome", baseURL: process.env.ECHO_TEST_URL || "http://127.0.0.1:3000" });

test("saved chats, retry, mobile navigation and clear", async ({ page }) => {
  await page.route("**/api/models", route => route.fulfill({ json: { provider: "local", configured: true, models: {} } }));
  let fail = true;
  await page.route("**/api/chat", async route => {
    const { message, history } = route.request().postDataJSON();
    if (fail) {
      fail = false;
      return route.fulfill({ status: 503, json: { detail: "Retry later" } });
    }
    return route.fulfill({ json: { reply: message + " reply " + history.length, memory: "Likes tea" } });
  });
  await page.goto("/");
  const input = page.getByLabel("Message Echo");
  async function send(text: string) {
    await input.fill(text);
    await input.press("Enter");
  }
  await send("First");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("First reply 0")).toBeVisible();
  await page.reload();
  await expect(page.getByText("First reply 0")).toBeVisible();
  const download = page.waitForEvent("download"); await page.getByLabel("Export Markdown").click(); expect((await download).suggestedFilename()).toMatch(/\.md$/);
  await page.getByRole("button", { name: "New chat", exact: true }).click();
  await send("Second");
  await expect(page.getByText("Second reply 0")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Chats" }).click();
  await page.getByRole("button", { name: "First" }).click();
  await send("Continue");
  await expect(page.getByText("Continue reply 1")).toBeVisible();
  page.on("dialog", dialog => dialog.accept());
  await page.getByLabel("Clear chat").click();
  await expect(page.getByText("Second reply 0")).toBeVisible();
  await page.getByLabel("Voice settings").click();
  await page.getByText("Forget facts (1)").click();
  await page.reload();
  await expect(page.getByText("Second reply 0")).toBeVisible();
  await expect(page.getByText(/Forget facts/)).toHaveCount(0);
});

test("live inference", async ({ page }) => {
  test.skip(!process.env.ECHO_LIVE);
  test.setTimeout(160000);
  await page.goto("/");
  await page.getByLabel("Message Echo").fill("What is 12 plus 7? Answer with digits only.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/19/).first()).toBeVisible({ timeout: 150000 });
});


test("browser inference", async ({ page }) => {
  test.skip(!process.env.ECHO_BROWSER);
  test.setTimeout(620000);
  page.on("pageerror", error => console.log(error.message));
  page.on("requestfailed", request => console.log(new URL(request.url()).pathname, request.failure()));
  await page.goto("/");
  await page.getByLabel("Model").selectOption("browser");
  await page.getByLabel("Message Echo").fill("Say hello");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Copy answer").or(page.getByRole("alert").filter({hasText: /Retry/}))).toBeVisible({ timeout: 610000 });
  await expect(page.getByLabel("Copy answer")).toBeVisible();
});

test("shared free model and voice controls", async ({ page }) => {
  await page.addInitScript(() => {
    class MockRecognition {
      onresult?: (event: unknown) => void;
      onend?: () => void;
      start() { this.onresult?.({ results: [[{ transcript: "Voice message" }]] }); this.onend?.(); }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: MockRecognition });
    window.speechSynthesis.speak = utterance => {
      document.body.dataset.spoken = utterance.text;
      document.body.dataset.speed = String(utterance.rate);
    };
    window.speechSynthesis.cancel = () => { delete document.body.dataset.spoken; };
  });
  await page.route("**/api/models", route => route.fulfill({ json: {
    provider: "openrouter", configured: true, models: { "openrouter/free": "Free auto", "demo:free": "Demo" },
  }}));
  await page.route("**/api/chat", route => {
    expect(route.request().headers().authorization).toBeUndefined();
    expect(route.request().postDataJSON().model).toBe("demo:free");
    return route.fulfill({ json: { reply: "**Done**" } });
  });
  await page.goto("/");
  await expect(page.getByLabel("Model")).toHaveValue("openrouter/free");
  await page.getByLabel("Model").selectOption("demo:free");
  await page.getByLabel("Voice settings").click();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.getByLabel(/Speed/).fill("1.3");
  await page.getByLabel("Close settings").click();
  await page.getByLabel("Dictate message").click();
  await expect(page.getByLabel("Message Echo")).toHaveValue("Voice message");
  await page.getByLabel("Send").click();
  await expect(page.locator("strong")).toHaveText("Done");
  await page.getByLabel("Read aloud").click();
  await expect(page.locator("body")).toHaveAttribute("data-spoken", "Done");
  await expect(page.locator("body")).toHaveAttribute("data-speed", /1\.3|1\.29/);
  await page.getByLabel("Stop reading").click();
  await expect(page.locator("body")).not.toHaveAttribute("data-spoken", "Done");
  await page.getByLabel("Toggle theme").click();
  await page.reload();
  await expect(page.locator(".night")).toBeVisible();
});

test("browser fallback and denied microphone permission", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { SpeechRecognition: class {
      onerror?: (event: unknown) => void;
      onend?: () => void;
      start() { this.onerror?.({ error: "not-allowed" }); this.onend?.(); }
    }});
  });
  await page.route("**/api/models", route => route.fulfill({ json: {
    provider: "openrouter", configured: false, models: { "openrouter/free": "Free auto" },
  }}));
  await page.goto("/");
  await expect(page.getByLabel("Model")).toHaveValue("browser");
  await page.getByLabel("Dictate message").click();
  await expect(page.getByText(/Allow microphone/)).toBeVisible();
  await expect(page.getByLabel("Message Echo")).toBeEditable();
});
