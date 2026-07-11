import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { EventImage } from "./components/EventImage";
import { defaultEvents } from "./data/defaultEvents";
import { compressImageFile } from "./lib/imageProcessing";
import { getStarterLessonPacks } from "./lib/lessonPack";
import { USER_EVENTS_STORAGE_KEY } from "./lib/storage";
import { IMPORT_LIMITS } from "./lib/timeline";

vi.mock("./lib/imageProcessing", () => ({
  compressImageFile: vi.fn()
}));

const TEACHER_GUIDE_URL =
  "https://github.com/WBmaker2/interactive-history-timeline/blob/main/docs/teacher/classroom-activity-guide.md";

function ensureLocalStorage(): Storage {
  if (typeof window !== "undefined") {
    Object.defineProperty(globalThis, "Storage", {
      value: window.Storage,
      configurable: true
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: window.localStorage,
      configurable: true
    });
  }

  const existing = globalThis.localStorage;

  if (typeof existing === "undefined" || typeof existing.clear !== "function") {
    const values = new Map<string, string>();
    const fallback: Storage = {
      getItem: (key) => (values.has(key) ? values.get(key) ?? null : null),
      setItem: (key, value) => {
        values.set(key, String(value));
      },
      removeItem: (key) => {
        values.delete(key);
      },
      clear: () => {
        values.clear();
      },
      key: (index) => {
        const keys = [...values.keys()];
        return keys[index] ?? null;
      },
      get length() {
        return values.size;
      }
    };

    Object.defineProperty(globalThis, "localStorage", {
      value: fallback,
      configurable: true
    });

    return fallback;
  }

  return existing;
}

describe("App", () => {
  function getImportFileInput(): HTMLInputElement {
    return screen.getByLabelText("JSON 파일 선택", { selector: "input" });
  }

  beforeEach(() => {
    ensureLocalStorage().clear();
    vi.restoreAllMocks();
  });

  it("renders default Joseon history events", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: /타임머신 슝슝/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /조선 건국/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /병자호란/ })).toBeInTheDocument();
  });

  it("links to the teacher activity guide", () => {
    render(<App />);

    const guideLink = screen.getByRole("link", { name: /교사용 수업 가이드/ });
    expect(guideLink).toBeInTheDocument();
    expect(guideLink).toHaveAttribute("href", TEACHER_GUIDE_URL);
    expect(guideLink).toHaveAttribute("target", "_blank");
    expect(guideLink).toHaveAttribute("rel", "noreferrer");
  });

  it("explains current local-device data scope and collaboration roadmap for teachers", () => {
    render(<App />);

    expect(
      screen.getByText(
        /현재 버전은 연표 데이터가 이 기기의 브라우저\(localStorage\)에만 저장됩니다\./i
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(/교사방 생성 후 조인 코드로 실시간 공동 연표 협업을 제공할 예정입니다\./i)
    ).toBeInTheDocument();
  });

  it("uses import-compatible maximum lengths on event fields", () => {
    render(<App />);

    expect(screen.getByLabelText("사건 이름")).toHaveAttribute("maxLength", String(IMPORT_LIMITS.title));
    expect(screen.getByLabelText("설명")).toHaveAttribute("maxLength", String(IMPORT_LIMITS.description));
    expect(screen.getByLabelText("그룹 이름")).toHaveAttribute("maxLength", String(IMPORT_LIMITS.groupName));
    expect(screen.getByLabelText("카테고리")).toHaveAttribute("maxLength", String(IMPORT_LIMITS.category));
    expect(screen.getByLabelText("이미지 URL 선택")).toHaveAttribute(
      "maxLength",
      String(IMPORT_LIMITS.imageSource)
    );
  });

  it("keeps group and image information collapsed until a student needs it", () => {
    render(<App />);

    const optionalDetails = screen.getByRole("group", { name: "모둠·이미지 추가 정보" });
    expect(optionalDetails).not.toHaveAttribute("open");
    expect(screen.getByRole("radio", { name: "파랑" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "핑크" })).not.toBeChecked();
  });

  it("shows a compressed upload preview and lets the student remove it", async () => {
    const user = userEvent.setup();
    vi.mocked(compressImageFile).mockResolvedValue({ ok: true, value: "data:image/webp;base64,UklGRg==" });
    render(<App />);

    await user.click(screen.getByText("모둠·이미지 추가 정보"));
    await user.upload(
      screen.getByLabelText("이미지 파일 선택"),
      new File(["image"], "event.png", { type: "image/png" })
    );

    expect(await screen.findByAltText("선택한 이미지 미리보기")).toHaveAttribute(
      "src",
      "data:image/webp;base64,UklGRg=="
    );
    expect(screen.getByText("이미지를 준비했습니다.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "이미지 제거" }));

    expect(screen.queryByAltText("선택한 이미지 미리보기")).not.toBeInTheDocument();
    expect(screen.getByText("이미지를 제거했습니다.")).toBeInTheDocument();
  });

  it("moves the mobile workspace to the new timeline card after adding an event", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    expect(screen.getByRole("tab", { name: "연표" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /측우기 정리/ })).toHaveFocus();
    });
  });

  it("clears active filters before focusing a newly added event in the mobile timeline", async () => {
    const user = userEvent.setup();
    render(<App />);

    const categoryFilter = screen.getByRole("combobox", { name: "연표 카테고리" });
    await user.selectOptions(categoryFilter, "전쟁");
    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "필터 밖 새 사건");
    await user.type(screen.getByLabelText("설명"), "활성 필터를 초기화하고 보여야 합니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const targetCard = screen.getByRole("button", { name: /필터 밖 새 사건/ });
    expect(categoryFilter).toHaveValue("");
    expect(screen.queryByRole("button", { name: "필터 초기화" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "연표" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(targetCard).toHaveFocus();
    });
  });

  it("clears active filters before focusing an imported event in the mobile timeline", async () => {
    const user = userEvent.setup();
    render(<App />);

    const searchFilter = screen.getByLabelText("사건 검색");
    await user.type(searchFilter, "임진왜란");
    const file = new File(
      [
        JSON.stringify({
          app: "interactive-history-timeline",
          version: 2,
          events: [
            {
              id: "imported-filter-focus",
              year: 1500,
              title: "필터 밖 가져온 사건",
              description: "가져온 뒤 필터를 초기화하고 보여야 합니다.",
              source: "user"
            }
          ]
        })
      ],
      "filtered-import.json",
      { type: "application/json" }
    );

    await user.upload(getImportFileInput(), file);

    const targetCard = await screen.findByRole("button", { name: /필터 밖 가져온 사건/ });
    expect(searchFilter).toHaveValue("");
    expect(screen.queryByRole("button", { name: "필터 초기화" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "연표" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(targetCard).toHaveFocus();
    });
  });

  it("clears active filters before focusing a directly applied starter event", async () => {
    const user = userEvent.setup();
    const targetEvent = getStarterLessonPacks()[0].events[0];
    render(<App />);

    const searchFilter = screen.getByLabelText("사건 검색");
    await user.type(searchFilter, "임진왜란");
    await user.click(screen.getByText("교사 도구"));
    await user.click(screen.getByRole("button", { name: "예시 수업팩 적용" }));

    const targetCard = screen.getByRole("button", { name: new RegExp(targetEvent.title) });
    expect(searchFilter).toHaveValue("");
    expect(screen.queryByRole("button", { name: "필터 초기화" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "연표" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(targetCard).toHaveFocus();
    });
  });

  it("moves the mobile workspace to detail when a timeline event is selected", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /훈민정음 창제/ }));

    expect(screen.getByRole("tab", { name: "상세" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "선택한 사건" })).toHaveFocus();
    });
  });

  it("moves the mobile workspace to input and focuses the year when editing", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));
    await user.click(screen.getByRole("button", { name: /측우기 정리/ }));
    await user.click(screen.getByRole("button", { name: "사건 수정" }));

    expect(screen.getByRole("tab", { name: "입력" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(screen.getByLabelText("연도")).toHaveFocus();
    });
  });

  it("applies a selected starter pack directly to the classroom timeline", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByText("교사 도구"));
    await user.click(screen.getByRole("button", { name: "예시 수업팩 적용" }));

    expect(screen.getByRole("tab", { name: "연표" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: /집현전 설치/ })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("예시 수업팩을 연표에 적용했습니다.");
  });

  it("preserves the existing event and exact saved envelope when starter replacement is cancelled", async () => {
    const user = userEvent.setup();
    const existingEnvelope = JSON.stringify({
      version: 2,
      events: [
        {
          id: "student-existing",
          year: 1450,
          title: "기존 학생 사건",
          description: "수업팩 적용을 취소해도 그대로 남아야 합니다.",
          source: "user"
        }
      ]
    });
    const packs = getStarterLessonPacks();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    localStorage.setItem(USER_EVENTS_STORAGE_KEY, existingEnvelope);

    render(<App />);

    await user.click(screen.getByText("교사 도구"));
    await user.click(screen.getByRole("button", { name: "예시 수업팩 적용" }));

    expect(confirmSpy).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: /기존 학생 사건/ })).toBeInTheDocument();
    for (const event of packs[0].events) {
      expect(screen.queryByRole("button", { name: new RegExp(event.title) })).not.toBeInTheDocument();
    }
    expect(localStorage.getItem(USER_EVENTS_STORAGE_KEY)).toBe(existingEnvelope);
    expect(screen.getByRole("status")).toHaveTextContent("예시 수업팩 적용을 취소했습니다.");
  });

  it("replaces student events with only the confirmed selected pack supplemental events", async () => {
    const user = userEvent.setup();
    const packs = getStarterLessonPacks();
    const selectedPack = packs[2];
    const defaultEventIds = new Set(defaultEvents.map((event) => event.id));
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    localStorage.setItem(
      USER_EVENTS_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        events: [
          {
            id: "student-replaced",
            year: 1450,
            title: "교체 전 학생 사건",
            description: "확인 뒤 선택한 수업팩 사건으로 교체됩니다.",
            source: "user"
          }
        ]
      })
    );

    render(<App />);

    await user.click(screen.getByText("교사 도구"));
    await user.selectOptions(screen.getByRole("combobox", { name: "예시 JSON 주제" }), selectedPack.id);
    await user.click(screen.getByRole("button", { name: "예시 수업팩 적용" }));

    expect(confirmSpy).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /교체 전 학생 사건/ })).not.toBeInTheDocument();
    for (const event of selectedPack.events) {
      expect(screen.getByRole("button", { name: new RegExp(event.title) })).toBeInTheDocument();
    }

    await waitFor(() => {
      const persisted = JSON.parse(localStorage.getItem(USER_EVENTS_STORAGE_KEY) ?? "") as {
        version: number;
        events: { id: string }[];
      };
      expect(persisted.version).toBe(2);
      expect(persisted.events.map((event) => event.id)).toEqual(selectedPack.events.map((event) => event.id));
      expect(persisted.events.some((event) => defaultEventIds.has(event.id))).toBe(false);
    });
  });

  it("shows a persistent export backup alert when saved events are corrupt", () => {
    localStorage.setItem("historyTimeline:userEvents", "{bad");

    render(<App />);

    expect(screen.getByRole("alert")).toHaveTextContent("저장된 학생 추가 사건을 읽지 못했습니다");
    expect(screen.getByRole("button", { name: "JSON 내보내기" })).toBeInTheDocument();
  });

  it("preserves corrupt saved events until an explicit event change", async () => {
    const user = userEvent.setup();
    const corruptPayload = "{corrupt-events";
    localStorage.setItem("historyTimeline:userEvents", corruptPayload);

    render(<App />);

    expect(localStorage.getItem("historyTimeline:userEvents")).toBe(corruptPayload);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "복구 후 사건");
    await user.type(screen.getByLabelText("설명"), "명시적 변경 뒤 저장되는 사건입니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem("historyTimeline:userEvents") ?? "")).toMatchObject({
        version: 2,
        events: [{ title: "복구 후 사건" }]
      });
    });
  });

  it("keeps the save warning visible after a normal add success message", async () => {
    const user = userEvent.setup();
    vi.spyOn(window.Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    expect(screen.getByRole("alert")).toHaveTextContent("저장하지 못했습니다");
    expect(screen.getByRole("status")).toHaveTextContent("측우기 정리 사건을 연표에 추가했습니다.");
    expect(screen.getByRole("button", { name: "JSON 내보내기" })).toBeInTheDocument();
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

  it("filters current timeline events and keeps the selected detail stable", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /훈민정음 반포/ }));
    await user.selectOptions(screen.getByRole("combobox", { name: "연표 카테고리" }), "전쟁");

    const timeline = screen.getByRole("list", { name: "역사 연표" });
    expect(within(timeline).getByRole("button", { name: /임진왜란/ })).toBeInTheDocument();
    expect(within(timeline).queryByRole("button", { name: /훈민정음 반포/ })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "선택한 사건 상세" })).toHaveTextContent("훈민정음 반포");
    expect(screen.getByRole("button", { name: "필터 초기화" })).toBeInTheDocument();

    await user.clear(screen.getByLabelText("사건 검색"));
    await user.type(screen.getByLabelText("사건 검색"), "없는 사건");

    expect(screen.getByText("조건에 맞는 사건이 없습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "필터 초기화" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "필터 초기화" }));

    expect(within(timeline).getByRole("button", { name: /훈민정음 반포/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "필터 초기화" })).not.toBeInTheDocument();
  });

  it("renders readable year-gap labels in horizontal and vertical timelines", async () => {
    const user = userEvent.setup();
    render(<App />);

    const gapSummary = screen.getByLabelText("이전 사건에서 146년 뒤");
    expect(gapSummary).toHaveTextContent("146년 뒤");
    expect(gapSummary.closest("li")).toHaveStyle({ "--timeline-gap": "163px" });

    await user.click(screen.getByRole("button", { name: "세로 보기" }));

    expect(screen.getByRole("list", { name: "역사 연표" })).toHaveAttribute("data-view-mode", "vertical");
    expect(screen.getByLabelText("이전 사건에서 146년 뒤")).toHaveTextContent("146년 뒤");
  });

  it("adds a student event with group metadata and displays it", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.type(screen.getByLabelText("그룹 이름"), "4조");
    await user.click(screen.getByRole("radio", { name: "핑크" }));
    await user.type(screen.getByLabelText("카테고리"), "과학");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const timeline = screen.getByRole("list", { name: "역사 연표" });
    expect(within(timeline).getByText("4조")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /측우기 정리/ }));

    const detail = screen.getByRole("region", { name: "선택한 사건 상세" });
    expect(within(detail).getByText("4조")).toBeInTheDocument();
    expect(within(detail).getByText("과학")).toBeInTheDocument();
    expect(within(detail).getByText("측우기 정리")).toBeInTheDocument();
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

  it("supports editing a student event and preserves sorted order", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    await user.type(screen.getByLabelText("연도"), "1500");
    await user.type(screen.getByLabelText("사건 이름"), "국방 개혁");
    await user.type(screen.getByLabelText("설명"), "군사 기술 정비 사건입니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const timeline = screen.getByRole("list", { name: "역사 연표" });
    const cardButtons = () => within(timeline).getAllByRole("button");
    const firstIndex = cardButtons().findIndex((card) => within(card).queryByText("측우기 정리"));
    const secondIndex = cardButtons().findIndex((card) => within(card).queryByText("국방 개혁"));
    expect(firstIndex).toBeLessThan(secondIndex);

    const timelineButtons = cardButtons();
    await user.click(timelineButtons[secondIndex]);
    await user.click(await screen.findByRole("button", { name: "사건 수정" }));
    await user.clear(screen.getByLabelText("연도"));
    await user.type(screen.getByLabelText("연도"), "1350");
    await user.click(screen.getByRole("button", { name: "사건 저장" }));

    const reorderedCards = within(timeline).getAllByRole("button");
    const reorderedFirstIndex = reorderedCards.findIndex((card) => within(card).queryByText("국방 개혁"));
    const reorderedSecondIndex = reorderedCards.findIndex((card) => within(card).queryByText("측우기 정리"));
    expect(reorderedFirstIndex).toBeLessThan(reorderedSecondIndex);
    expect(await screen.findByRole("status")).toHaveTextContent("국방 개혁 사건을 수정했습니다.");
  });

  it("allows deleting a student event with confirmation and selects another event", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    await user.click(screen.getByRole("button", { name: /측우기 정리/ }));
    await user.click(screen.getByRole("button", { name: "사건 삭제" }));

    expect(screen.queryByRole("button", { name: /측우기 정리/ })).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "임진왜란" })).toBeInTheDocument();
  });

  it("keeps default events read-only for edit/delete actions", async () => {
    const user = userEvent.setup();
    render(<App />);

    const detail = screen.getByRole("region", { name: "선택한 사건 상세" });
    await user.click(screen.getByRole("button", { name: /조선 건국/ }));

    expect(within(detail).queryByRole("button", { name: "사건 수정" })).not.toBeInTheDocument();
    expect(within(detail).queryByRole("button", { name: "사건 삭제" })).not.toBeInTheDocument();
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

  it("keeps unsaved add-form draft when switching timeline views", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "초안 사건");
    await user.type(screen.getByLabelText("설명"), "초안 설명");
    await user.type(screen.getByLabelText("그룹 이름"), "임시조");

    await user.click(screen.getByRole("button", { name: "세로 보기" }));

    expect(screen.getByLabelText("연도")).toHaveValue(1450);
    expect(screen.getByLabelText("사건 이름")).toHaveValue("초안 사건");
    expect(screen.getByLabelText("설명")).toHaveValue("초안 설명");
    expect(screen.getByLabelText("그룹 이름")).toHaveValue("임시조");
  });

  it("keeps user events when reset is cancelled", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));
    await user.click(screen.getByRole("button", { name: "오늘 수업 초기화" }));

    expect(screen.getByRole("button", { name: /측우기 정리/ })).toBeInTheDocument();
  });

  it("returns to defaults when today’s class is reset", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "수업 초기화 동작을 확인하기 위한 사건입니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    await user.click(screen.getByRole("button", { name: /측우기 정리/ }));
    await user.click(screen.getByRole("button", { name: "사건 수정" }));
    await user.click(screen.getByRole("button", { name: "세로 보기" }));

    await user.click(screen.getByRole("button", { name: "오늘 수업 초기화" }));

    expect(await screen.findByRole("status")).toHaveTextContent("학생이 추가한 사건을 초기화했습니다.");
    expect(screen.getByRole("list", { name: "역사 연표" })).toHaveAttribute("data-view-mode", "horizontal");
    expect(screen.queryByRole("button", { name: /측우기 정리/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "조선 건국" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "새 사건 추가" })).toBeInTheDocument();
  });

  it("normalizes the classroom view when reset is clicked without student events", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "세로 보기" }));
    await user.click(screen.getByRole("button", { name: /훈민정음 창제/ }));
    await user.type(screen.getByLabelText("사건 이름"), "지워질 초안");
    await user.click(screen.getByRole("button", { name: "오늘 수업 초기화" }));

    expect(await screen.findByRole("status")).toHaveTextContent("초기화할 학생 추가 사건이 없습니다.");
    expect(screen.getByRole("list", { name: "역사 연표" })).toHaveAttribute("data-view-mode", "horizontal");
    expect(screen.getByRole("heading", { name: "조선 건국" })).toBeInTheDocument();
    expect(screen.getByLabelText("사건 이름")).toHaveValue("");
  });

  it("shows an error for invalid imports and preserves current events", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "과학 문화의 흐름을 살펴봅니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const file = new File(["{bad json"], "bad.json", { type: "application/json" });
    await user.upload(getImportFileInput(), file);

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
    await user.upload(getImportFileInput(), file);

    expect(await screen.findByRole("status")).toHaveTextContent("가져오기를 취소했습니다");
    expect(screen.getByRole("button", { name: /측우기 정리/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /가져온 사건/ })).not.toBeInTheDocument();
  });

  it("replaces all student events when a valid import is confirmed", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "측우기 정리");
    await user.type(screen.getByLabelText("설명"), "교체 대상 사건입니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));

    const importPayload = {
      app: "interactive-history-timeline",
      events: [
        {
          id: "imported-1",
          year: 1490,
          title: "가져온 사건 A",
          description: "새로 가져온 사건입니다.",
          source: "user",
          groupName: "1조",
          category: "군사"
        },
        {
          id: "imported-2",
          year: 1448,
          title: "가져온 사건 B",
          description: "새로 가져온 두번째 사건입니다.",
          source: "user",
          groupName: "2조",
          category: "문화"
        }
      ]
    };

    const file = new File([JSON.stringify(importPayload)], "import.json", { type: "application/json" });
    await user.upload(getImportFileInput(), file);

    expect(await screen.findByRole("status")).toHaveTextContent("2개의 사건을 가져왔습니다.");
    expect(screen.queryByRole("button", { name: /측우기 정리/ })).not.toBeInTheDocument();

    const timeline = screen.getByRole("list", { name: "역사 연표" });
    expect(within(timeline).getByRole("button", { name: /가져온 사건 A/i })).toBeInTheDocument();
    expect(within(timeline).getByRole("button", { name: /가져온 사건 B/i })).toBeInTheDocument();

    const summary = screen.getByRole("region", { name: "교사용 수업 요약" });
    expect(within(summary).getByText("학생 추가 2개")).toBeInTheDocument();
  });

  it("regenerates imported ids that are reserved by default events", async () => {
    const user = userEvent.setup();
    render(<App />);

    const file = new File(
      [
        JSON.stringify({
          app: "interactive-history-timeline",
          version: 2,
          events: [
            {
              id: "joseon-founded",
              year: 1450,
              title: "학생 조사 사건",
              description: "기본 사건 ID와 충돌하면 새 ID를 받아야 합니다."
            }
          ]
        })
      ],
      "reserved-id.json",
      { type: "application/json" }
    );
    await user.upload(getImportFileInput(), file);
    await user.click(screen.getByRole("button", { name: /학생 조사 사건/ }));

    expect(screen.getByRole("button", { name: "사건 수정" })).toBeInTheDocument();
  });

  it("downloads starter JSON for teacher demonstrations", async () => {
    const user = userEvent.setup();
    let capturedBlob: Blob | null = null;
    const createObjectUrl = vi.fn((_: Blob | string) => "blob:starter-json");
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn((blob: Blob) => {
        capturedBlob = blob;
        return createObjectUrl(blob);
      })
    });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const packs = getStarterLessonPacks();

    render(<App />);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "예시 JSON 주제" }),
      packs[2].id
    );
    await user.click(screen.getByRole("button", { name: "예시 JSON 받기" }));

    expect(capturedBlob).toBeInstanceOf(Blob);
    const parsedPayload = JSON.parse(await capturedBlob!.text()) as {
      app: string;
      events: { year: number }[];
    };

    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(parsedPayload.app).toBe("interactive-history-timeline");
    expect(parsedPayload.events.map((event) => event.year)).toEqual([...packs[2].events].map((event) => event.year).sort((a, b) => a - b));
    expect(await screen.findByRole("status")).toHaveTextContent("예시 JSON 파일을 준비했습니다");
  });
});

describe("EventImage", () => {
  it("shows the history badge after an image error", () => {
    render(<EventImage src="https://example.com/missing.jpg" alt="" loading="lazy" />);

    const image = screen.getByAltText("");
    fireEvent.error(image);

    expect(screen.queryByAltText("")).not.toBeInTheDocument();
    expect(screen.getByText("史")).toBeInTheDocument();
  });
});
