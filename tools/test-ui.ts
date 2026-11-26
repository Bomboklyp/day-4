import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, expect, type Page } from "playwright/test";
import { ApiClient } from "../tests/http-smoke";
import { demoPassword } from "./init-db";

export async function verifyBrowser(base: string) {
  const browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROME_EXECUTABLE ??
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  const errors: string[] = [],
    screenshots: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/hydration/i.test(message.text())) errors.push(message.text());
  });
  await mkdir(".verification/day4/screens", { recursive: true });
  async function ready() {
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
  }
  async function shot(name: string) {
    await ready();
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      `overflow: ${name}`,
    );
    const path = `.verification/day4/screens/${name}.png`;
    await page.screenshot({ path, fullPage: name.startsWith("responsive-") });
    screenshots.push(path);
  }
  async function login(account: string) {
    await page.goto(base + "/login");
    await page
      .getByLabel("Электронная почта", { exact: true })
      .fill(`${account}@workflow.local`);
    await page.getByLabel("Пароль", { exact: true }).fill(demoPassword);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await page.waitForURL("**/requests");
    await ready();
    const session = (await context.cookies()).find(
      (cookie) => cookie.name === "workflow_session",
    );
    assert.ok(session?.httpOnly);
  }
  async function open(title: string) {
    await page.getByRole("button", { name: title, exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  }
  try {
    await page.goto(base + "/requests");
    await page.waitForURL("**/login?**");
    await shot("4.02-expired-login-1280");
    for (const [width, height] of [
      [1280, 900],
      [768, 1024],
      [360, 813],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(base + "/register");
      await shot(`4.01-register-${width}`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await login("client");
    await expect(
      page.getByRole("heading", { name: "Мои заявки", exact: true }),
    ).toBeVisible();
    await shot("4.03-client-requests-1280");
    await page.goto(base + "/requests/new");
    await ready();
    await page
      .getByLabel("Название", { exact: true })
      .fill("Не работает доступ к CRM");
    await page
      .getByLabel("Описание", { exact: true })
      .fill(
        "После обновления не удаётся войти в CRM. Появляется сообщение «Доступ запрещён». Проблема затрагивает отдел продаж.",
      );
    await shot("4.04-client-create-1280");
    await page
      .getByRole("button", { name: "Создать заявку", exact: true })
      .click();
    await page.waitForURL(/\/requests\/\d+$/);
    const createdId = Number(page.url().split("/").at(-1));
    await expect(
      page.getByRole("heading", {
        name: "Не работает доступ к CRM",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Назначить исполнителя", exact: true }),
    ).toHaveCount(0);
    await page.reload();
    await ready();
    assert.ok((await page.content()).includes("Не работает доступ к CRM"));
    await login("operator");
    await page.goto(base + "/requests/1042");
    await ready();
    await open("Назначить исполнителя");
    await page
      .getByRole("dialog")
      .getByLabel("Комментарий", { exact: true })
      .fill("Проверьте права доступа группы");
    await page
      .getByRole("dialog")
      .getByLabel("Исполнитель", { exact: true })
      .selectOption("user-3");
    await shot("4.06-operator-assign-1280");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Назначить", exact: true })
      .focus();
    await page.keyboard.press("Tab");
    assert.equal(
      await page
        .getByRole("button", { name: "Закрыть окно", exact: true })
        .evaluate((element) => element === document.activeElement),
      true,
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await open("Назначить исполнителя");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Назначить", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    const operator = new ApiClient(base);
    await operator.login("operator");
    await operator.patch(1042, { assignee_id: "user-3" });
    await login("agent");
    await shot("4.05-agent-requests-1280");
    await page.goto(base + "/requests/1042");
    await ready();
    await expect(
      page.getByRole("button", { name: "Назначить исполнителя", exact: true }),
    ).toHaveCount(0);
    await open("Изменить статус");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Сохранить", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await open("Изменить статус");
    await page
      .getByLabel("Новый статус", { exact: true })
      .selectOption("waiting");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Сохранить", exact: true })
      .click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
      "Укажите причину ожидания.",
    );
    await shot("4.10-waiting-validation-1280");
    await page
      .getByLabel("Причина ожидания", { exact: true })
      .fill("Ожидаем ответ клиента");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Сохранить", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await open("Изменить статус");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Сохранить", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await open("Зафиксировать решение");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Отправить решение", exact: true })
      .click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
      "Опишите результат решения.",
    );
    await shot("4.09-resolution-validation-1280");
    await page.keyboard.press("Escape");
    await open("Зафиксировать решение");
    await page
      .getByLabel("Результат решения", { exact: true })
      .fill("Восстановлены права группы. Вход в CRM проверен.");
    await shot("4.08-resolution-1280");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Отправить решение", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await page.goto(base + "/requests/new");
    await page.waitForURL("**/403");
    await shot("4.12-forbidden-1280");
    await login("operator");
    await page.goto(base + "/requests/1042");
    await ready();
    await open("Закрыть заявку");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Закрыть заявку", exact: true })
      .click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
      "Укажите причину ручного закрытия.",
    );
    await shot("4.11-close-validation-1280");
    await page
      .getByLabel("Причина закрытия", { exact: true })
      .fill("Клиент подтвердил восстановление доступа");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Закрыть заявку", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    const admin = new ApiClient(base);
    await admin.login("admin");
    await admin.call("/api/users/user-4", "PATCH", { is_active: true });
    await page.goto(base + `/requests/${createdId}`);
    await ready();
    await open("Назначить исполнителя");
    await page
      .getByRole("dialog")
      .getByLabel("Исполнитель", { exact: true })
      .selectOption("user-4");
    await admin.call("/api/users/user-4", "PATCH", { is_active: false });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Назначить", exact: true })
      .click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
      "Деактивированный сотрудник",
    );
    await shot("4.07-inactive-assignee-1280");
    await page.keyboard.press("Escape");
    await page.reload();
    await ready();
    const priority = page.getByLabel("Приоритет", { exact: true });
    const beforePriority = await priority.inputValue();
    const targetPriority = beforePriority === "low" ? "high" : "low";
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/api/requests/${createdId}`, async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      await gate;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: 500 }),
      });
    });
    await priority.selectOption(targetPriority);
    await expect(priority).toHaveValue(targetPriority);
    release();
    await expect(
      page.getByText(/Предыдущее значение восстановлено/),
    ).toBeVisible();
    await expect(priority).toHaveValue(beforePriority);
    await page.unroute(`**/api/requests/${createdId}`);
    await priority.selectOption(targetPriority);
    await expect(
      page.getByRole("button", { name: "Отменить изменение", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Отменить изменение", exact: true })
      .click();
    await expect(priority).toHaveValue(beforePriority);
    await page
      .getByLabel("Ваш комментарий", { exact: true })
      .fill("Комментарий сохранён в PostgreSQL");
    await page
      .getByRole("button", { name: "Отправить комментарий", exact: true })
      .click();
    await expect(
      page.getByText("Комментарий сохранён в PostgreSQL", { exact: true }),
    ).toBeVisible();
    for (const [width, height] of [
      [360, 813],
      [768, 1024],
      [1280, 900],
    ]) {
      await page.setViewportSize({ width, height });
      for (const [name, path] of [
        ["requests", "/requests"],
        ["detail", `/requests/${createdId}`],
        ["create", "/requests/new"],
        ["profile", "/profile"],
      ]) {
        await page.goto(base + path);
        await shot(`responsive-${name}-${width}`);
      }
    }
    await page
      .getByLabel("Плотность списка", { exact: true })
      .selectOption("compact");
    await page.reload();
    await ready();
    await expect(
      page.getByLabel("Плотность списка", { exact: true }),
    ).toHaveValue("compact");
    await page
      .getByRole("button", { name: "Выйти из аккаунта", exact: true })
      .click();
    await page.waitForURL("**/login");
    await page.goto(base + "/register");
    await page.getByLabel("Имя", { exact: true }).fill("Новый клиент");
    await page
      .getByLabel("Компания", { exact: true })
      .fill("Компания проверки");
    await page
      .getByLabel("Электронная почта", { exact: true })
      .fill("browser@example.com");
    await page.getByLabel("Пароль", { exact: true }).fill(demoPassword);
    await page
      .getByRole("button", { name: "Зарегистрироваться", exact: true })
      .click();
    await page.waitForURL("**/requests");
    await ready();
    await expect(
      page.getByRole("heading", { name: "Заявок пока нет", exact: true }),
    ).toBeVisible();
    assert.deepEqual(errors, []);
    console.log(
      `OK browser: login, registration, roles, forms, keyboard, UI settings; ${screenshots.length} screenshots`,
    );
    return { screenshots, errors, createdId };
  } finally {
    await context.close();
    await browser.close();
  }
}
