import { expect, test, type Page } from "@playwright/test";

const BROKEN_IMAGE_URL = "https://images.example.test/broken-history.png";
const EXPECTED_BROKEN_IMAGE_404 = {
  url: BROKEN_IMAGE_URL,
  message: /Failed to load resource.*404/i
};

type ExpectedConsoleError = {
  url: string;
  message: RegExp;
};

function captureUnexpectedConsoleErrors(page: Page, allowed: readonly ExpectedConsoleError[] = []): () => void {
  const messages: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error") {
      return;
    }

    const text = message.text();
    const locationUrl = message.location().url;
    const isAllowed = allowed.some(
      (expectedError) => expectedError.url === locationUrl && expectedError.message.test(text)
    );
    if (!isAllowed) {
      messages.push(locationUrl ? `${text} (${locationUrl})` : text);
    }
  });
  page.on("pageerror", (error) => messages.push(error.message));

  return () => expect(messages).toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
}

async function addEvent(
  page: Page,
  { year, title, description, imageUrl }: { year: number; title: string; description: string; imageUrl?: string }
): Promise<void> {
  await page.getByLabel("연도").fill(String(year));
  await page.getByLabel("사건 이름").fill(title);
  await page.getByLabel("설명").fill(description);

  if (imageUrl) {
    await page.locator("details.optional-event-fields > summary").click();
    await page.getByLabel("이미지 URL 선택").fill(imageUrl);
  }

  await page.getByRole("button", { name: "사건 추가" }).click();
  await expect(page.getByRole("button", { name: new RegExp(title) })).toBeVisible();
}

test("mobile add-select-edit flow keeps the active panel visible", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "모바일 작업 탭 흐름은 모바일 프로젝트에서 확인합니다.");
  const assertConsoleClean = captureUnexpectedConsoleErrors(page);

  await page.goto("/");
  await addEvent(page, {
    year: 1500,
    title: "모바일 조사 사건",
    description: "모바일 작업 탭 이동을 확인하는 학생 조사 사건입니다."
  });

  await expect(page.getByRole("tab", { name: "연표" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#workspace-timeline")).toBeVisible();
  expect((await page.locator("#workspace-timeline").boundingBox())?.y).toBeLessThan(844);

  await page.getByRole("button", { name: /모바일 조사 사건/ }).click();
  await expect(page.getByRole("tab", { name: "상세" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#workspace-detail")).toBeVisible();

  await page.getByRole("button", { name: "사건 수정" }).click();
  await expect(page.getByRole("tab", { name: "입력" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("연도")).toBeFocused();

  await expectNoHorizontalOverflow(page);
  assertConsoleClean();
});

test("starter pack application emits no duplicate-key console error", async ({ page }) => {
  const assertConsoleClean = captureUnexpectedConsoleErrors(page);

  await page.goto("/");
  await page.locator("details.teacher-tools > summary").click();
  await page.getByRole("button", { name: "예시 수업팩 적용" }).click();

  await expect(page.getByRole("status")).toContainText("예시 수업팩을 연표에 적용했습니다");
  await expect(page.getByRole("button", { name: /측우기 제작/ })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  assertConsoleClean();
});

test("filters and year-gap labels remain usable on desktop and mobile", async ({ page }, testInfo) => {
  const assertConsoleClean = captureUnexpectedConsoleErrors(page);

  await page.goto("/");
  if (testInfo.project.name === "mobile") {
    await page.getByRole("tab", { name: "연표" }).click();
  }
  const gapLabel = page.getByText("146년 뒤", { exact: true });
  await gapLabel.scrollIntoViewIfNeeded();
  await expect(gapLabel).toBeVisible();

  await page.getByLabel("사건 검색").fill("임진왜란");
  await expect(page.getByRole("button", { name: /임진왜란/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "필터 초기화" })).toBeVisible();
  await page.getByRole("button", { name: "필터 초기화" }).click();

  await page.getByRole("button", { name: "세로 보기" }).click();
  await expect(page.getByRole("button", { name: "세로 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(gapLabel).toBeVisible();

  await expectNoHorizontalOverflow(page);
  assertConsoleClean();
});

test("broken-image allowance rejects an unrelated 404 console error", async ({ page }) => {
  const assertConsoleClean = captureUnexpectedConsoleErrors(page, [EXPECTED_BROKEN_IMAGE_404]);

  await page.goto("/");
  await page.evaluate(() => console.error("Failed to load resource: unrelated request returned 404"));

  expect(assertConsoleClean).toThrow(/Failed to load resource/);
});

test("broken remote images fall back to the history badge", async ({ page }) => {
  const assertConsoleClean = captureUnexpectedConsoleErrors(page, [EXPECTED_BROKEN_IMAGE_404]);
  let imageRequestCount = 0;
  await page.route(BROKEN_IMAGE_URL, async (route) => {
    expect(route.request().url()).toBe(BROKEN_IMAGE_URL);
    imageRequestCount += 1;
    await route.fulfill({ status: 404, contentType: "image/png", body: "" });
  });

  await page.goto("/");
  await addEvent(page, {
    year: 1640,
    title: "원격 이미지 실패 사건",
    description: "불러오지 못한 원격 이미지는 역사 배지로 바뀌어야 합니다.",
    imageUrl: BROKEN_IMAGE_URL
  });
  await page.getByRole("button", { name: /원격 이미지 실패 사건/ }).click();

  await expect(page.locator(".detail-media .detail-badge")).toBeVisible();
  expect(imageRequestCount).toBeGreaterThan(0);
  await expectNoHorizontalOverflow(page);
  assertConsoleClean();
});

test("update history excludes untabbable controls and restores focus", async ({ page }) => {
  const assertConsoleClean = captureUnexpectedConsoleErrors(page);

  await page.goto("/");
  await expect(page).toHaveURL(/\/interactive-history-timeline\/$/);
  const trigger = page.getByRole("button", { name: "업데이트 내역" });
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "업데이트 내역" });
  const closeButton = dialog.getByRole("button", { name: "업데이트 내역 닫기" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("time")).toHaveText(["2026-07-12", "2026-07-12", "2026-05-05", "2026-04-20"]);
  await expect(dialog.locator("h3")).toHaveText([
    "통합 데이터·협업 안정화",
    "수업 안정성·모바일·협업 개선",
    "교사용 수업 운영 개선",
    "디지털 역사 연표 첫 버전"
  ]);
  await expect(closeButton).toBeFocused();

  await closeButton.evaluate((button) => {
    const untabbableLink = document.createElement("a");
    untabbableLink.href = "#ignored-update-link";
    untabbableLink.tabIndex = -1;
    untabbableLink.textContent = "탭 제외 링크";
    const hiddenButton = document.createElement("button");
    hiddenButton.type = "button";
    hiddenButton.style.display = "none";
    hiddenButton.textContent = "숨김 버튼";
    button.after(untabbableLink, hiddenButton);
  });

  await page.keyboard.press("Tab");
  await expect(closeButton).toBeFocused();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  await closeButton.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(closeButton).toBeFocused();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  await expectNoHorizontalOverflow(page);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(closeButton).toBeFocused();
  await closeButton.click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  assertConsoleClean();
});
