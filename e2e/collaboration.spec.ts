import { expect, test, type Page } from "@playwright/test";

function captureUnexpectedConsoleErrors(page: Page): () => void {
  const messages: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      messages.push(message.text());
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

async function openTeacherTools(page: Page): Promise<void> {
  await page.locator("details.teacher-tools > summary").click();
  await expect(page.locator("details.teacher-tools")).toHaveAttribute("open", "");
}

test("two pages synchronize an event through BroadcastChannel", async ({ page: teacher, context }, testInfo) => {
  const assertTeacherConsoleClean = captureUnexpectedConsoleErrors(teacher);
  await teacher.goto("/");
  await openTeacherTools(teacher);
  await teacher.getByRole("button", { name: "방 만들기" }).click();
  await expect(teacher.getByText(/교사로 연결됨/)).toBeVisible();

  const roomCode = await teacher.locator(".collaboration-room-code strong").innerText();
  const student = await context.newPage();
  const assertStudentConsoleClean = captureUnexpectedConsoleErrors(student);
  await student.goto("/");
  await openTeacherTools(student);
  await student.getByLabel("참여 코드").fill(roomCode);
  await student.getByRole("button", { name: "참여" }).click();
  await expect(student.getByText(/학생으로 연결됨/)).toBeVisible();

  await teacher.getByLabel("연도").fill("1502");
  await teacher.getByLabel("사건 이름").fill("협업 동기화 사건");
  await teacher.getByLabel("설명").fill("두 번째 탭으로 전달되는 학생 조사 사건입니다.");
  await teacher.getByRole("button", { name: "사건 추가" }).click();

  const synchronizedCard = student.locator(".timeline-card").filter({ hasText: "협업 동기화 사건" });
  await expect(synchronizedCard).toHaveCount(1);
  if (testInfo.project.name === "mobile") {
    await student.getByRole("tab", { name: "연표" }).click();
  }
  await expect(synchronizedCard).toBeVisible();
  await expectNoHorizontalOverflow(teacher);
  await expectNoHorizontalOverflow(student);
  assertTeacherConsoleClean();
  assertStudentConsoleClean();
  await student.close();
});
