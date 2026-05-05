import "@testing-library/jest-dom/vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders default Joseon history events", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: /타임머신 슝슝/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /조선 건국/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /병자호란/ })).toBeInTheDocument();
  });

  it("adds a student event and shows it on the timeline", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const timeline = screen.getByRole("list", { name: "역사 연표" });
    expect(within(timeline).getByRole("button", { name: /측우기 정리/ })).toBeInTheDocument();
  });

  it("updates the teacher summary when a student event is added", async () => {
    const user = userEvent.setup();
    render(<App />);

    const summary = screen.getByRole("region", { name: "교사용 수업 요약" });
    expect(within(summary).getByText("전체 10개")).toBeInTheDocument();
    expect(within(summary).getByText("학생 추가 0개")).toBeInTheDocument();
    expect(within(summary).getByText("1392-1636년")).toBeInTheDocument();

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    expect(within(summary).getByText("전체 11개")).toBeInTheDocument();
    expect(within(summary).getByText("학생 추가 1개")).toBeInTheDocument();
  });

  it("updates the detail panel when an event is selected", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /훈민정음 창제/ }));

    const detail = screen.getByRole("region", { name: "선택한 사건 상세" });
    expect(within(detail).getByRole("heading", { name: "훈민정음 창제" })).toBeInTheDocument();
  });

  it("switches between horizontal and vertical timeline views", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "세로 보기" }));

    expect(screen.getByRole("list", { name: "역사 연표" })).toHaveAttribute("data-view-mode", "vertical");
  });

  it("keeps user events when reset is cancelled", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));
    await user.click(screen.getByRole("button", { name: "초기화" }));

    expect(screen.getByRole("button", { name: /측우기 정리/ })).toBeInTheDocument();
  });

  it("shows an error for invalid imports and preserves current events", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const file = new File(["{bad json"], "bad.json", { type: "application/json" });
    const fileInput = document.querySelector<HTMLInputElement>('input[name="timelineImport"]');
    expect(fileInput).not.toBeNull();
    await user.upload(fileInput!, file);

    expect(await screen.findByRole("alert")).toHaveTextContent("JSON 파일을 읽을 수 없습니다");
    expect(screen.getByRole("button", { name: /측우기 정리/ })).toBeInTheDocument();
  });

  it("keeps current student events when a valid import is cancelled", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const importPayload = {
      app: "interactive-history-timeline",
      events: [
        {
          id: "imported-event",
          year: 1500,
          title: "가져온 사건",
          description: "가져오기 취소 확인용 사건입니다.",
          source: "user"
        }
      ]
    };
    const file = new File([JSON.stringify(importPayload)], "import.json", { type: "application/json" });
    const fileInput = document.querySelector<HTMLInputElement>('input[name="timelineImport"]');
    expect(fileInput).not.toBeNull();
    await user.upload(fileInput!, file);

    expect(await screen.findByRole("status")).toHaveTextContent("가져오기를 취소했습니다");
    expect(screen.getByRole("button", { name: /측우기 정리/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /가져온 사건/ })).not.toBeInTheDocument();
  });

  it("downloads starter JSON for teacher demonstrations", async () => {
    const user = userEvent.setup();
    const createObjectUrl = vi.fn(() => "blob:starter-json");
    Object.defineProperty(URL, "createObjectURL", { value: createObjectUrl, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<App />);

    await user.click(screen.getByRole("button", { name: "예시 JSON 받기" }));

    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("status")).toHaveTextContent("예시 JSON 파일을 준비했습니다");
  });
});
