import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { EventImage } from "./components/EventImage";
import { ROOM_CODE_LENGTH } from "./collaboration/protocol";
import { createBroadcastTransport } from "./collaboration/broadcastTransport";
import { defaultEvents } from "./data/defaultEvents";
import { APP_UPDATES } from "./data/appUpdates";
import { compressImageFile } from "./lib/imageProcessing";
import { getStarterLessonPacks } from "./lib/lessonPack";
import { USER_EVENTS_STORAGE_KEY } from "./lib/storage";
import { IMPORT_LIMITS } from "./lib/timeline";

vi.mock("./lib/imageProcessing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/imageProcessing")>();
  return { ...actual, compressImageFile: vi.fn() };
});

const TEACHER_GUIDE_URL =
  "https://github.com/WBmaker2/interactive-history-timeline/blob/main/docs/teacher/classroom-activity-guide.md";

class AppTestBroadcastChannel {
  static channels = new Map<string, Set<AppTestBroadcastChannel>>();
  private readonly listeners = new Set<(event: MessageEvent) => void>();
  private closed = false;

  constructor(readonly name: string) {
    const peers = AppTestBroadcastChannel.channels.get(name) ?? new Set<AppTestBroadcastChannel>();
    peers.add(this);
    AppTestBroadcastChannel.channels.set(name, peers);
  }

  addEventListener(type: "message", listener: (event: MessageEvent) => void) {
    if (type === "message") {
      this.listeners.add(listener);
    }
  }

  removeEventListener(type: "message", listener: (event: MessageEvent) => void) {
    if (type === "message") {
      this.listeners.delete(listener);
    }
  }

  postMessage(data: unknown) {
    for (const peer of AppTestBroadcastChannel.channels.get(this.name) ?? []) {
      if (peer !== this && !peer.closed) {
        queueMicrotask(() => peer.listeners.forEach((listener) => listener({ data } as MessageEvent)));
      }
    }
  }

  close() {
    this.closed = true;
    const peers = AppTestBroadcastChannel.channels.get(this.name);
    peers?.delete(this);
    if (peers?.size === 0) {
      AppTestBroadcastChannel.channels.delete(this.name);
    }
  }

  static reset() {
    AppTestBroadcastChannel.channels.clear();
  }
}

const originalBroadcastChannel = Object.getOwnPropertyDescriptor(globalThis, "BroadcastChannel");

async function flushAppBroadcast() {
  await act(async () => {
    for (let index = 0; index < 6; index += 1) {
      await new Promise<void>((resolve) => queueMicrotask(resolve));
    }
  });
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });

  return { promise, resolve };
}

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

function ensureDialogApi(): void {
  if (typeof HTMLDialogElement.prototype.showModal !== "function") {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value: function showModal(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      }
    });
  }

  if (typeof HTMLDialogElement.prototype.close !== "function") {
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value: function close(this: HTMLDialogElement) {
        this.removeAttribute("open");
        this.dispatchEvent(new Event("close"));
      }
    });
  }
}

describe("App", () => {
  function getImportFileInput(): HTMLInputElement {
    return screen.getByLabelText("JSON 파일 선택", { selector: "input" });
  }

  beforeEach(() => {
    ensureLocalStorage().clear();
    ensureDialogApi();
    vi.restoreAllMocks();
    vi.mocked(compressImageFile).mockReset();
    AppTestBroadcastChannel.reset();
    Object.defineProperty(globalThis, "BroadcastChannel", {
      configurable: true,
      value: AppTestBroadcastChannel as unknown as typeof BroadcastChannel
    });
  });

  afterEach(() => AppTestBroadcastChannel.reset());

  afterAll(() => {
    if (originalBroadcastChannel) {
      Object.defineProperty(globalThis, "BroadcastChannel", originalBroadcastChannel);
    } else {
      Reflect.deleteProperty(globalThis, "BroadcastChannel");
    }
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

  it("opens the update history dialog with the four dated releases in newest-first order", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "업데이트 내역" }));

    const dialog = screen.getByRole("dialog", { name: "업데이트 내역" });
    expect(dialog).toHaveAttribute("open");
    expect(within(dialog).getByRole("heading", { name: "업데이트 내역" })).toBeInTheDocument();
    expect(within(dialog).getAllByRole("time").map((time) => time.getAttribute("datetime"))).toEqual([
      "2026-07-12",
      "2026-07-12",
      "2026-05-05",
      "2026-04-20"
    ]);
    expect(APP_UPDATES).toEqual([
      {
        date: "2026-07-12",
        kind: "개선",
        title: "통합 데이터·협업 안정화",
        details: ["기본 사건 ID 보호", "사라진 사건 편집 자동 취소", "WebSocket 응답 검증"]
      },
      {
        date: "2026-07-12",
        kind: "개선",
        title: "수업 안정성·모바일·협업 개선",
        details: ["안전한 저장과 가져오기", "모바일 작업 탭과 시간 간격", "이미지 처리와 교사방 협업"]
      },
      {
        date: "2026-05-05",
        kind: "개선",
        title: "교사용 수업 운영 개선",
        details: ["사건 수정·삭제", "모둠 정보와 수업 주제팩", "교사용 수업 가이드"]
      },
      {
        date: "2026-04-20",
        kind: "개발",
        title: "디지털 역사 연표 첫 버전",
        details: ["사건 입력과 연도순 정렬", "가로·세로 연표", "JSON 저장과 불러오기"]
      }
    ]);
  });

  it("closes update history with its close button and restores focus to the trigger", async () => {
    const user = userEvent.setup();
    render(<App />);

    const trigger = screen.getByRole("button", { name: "업데이트 내역" });
    await user.click(trigger);
    await user.click(screen.getByRole("button", { name: "업데이트 내역 닫기" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "업데이트 내역" })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("closes update history with Escape and restores focus to the trigger", async () => {
    const user = userEvent.setup();
    render(<App />);

    const trigger = screen.getByRole("button", { name: "업데이트 내역" });
    await user.click(trigger);
    fireEvent(screen.getByRole("dialog", { name: "업데이트 내역" }), new Event("cancel", { cancelable: true }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "업데이트 내역" })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("ignores untabbable and CSS-hidden controls when looping update history focus", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "업데이트 내역" }));

    const dialog = screen.getByRole("dialog", { name: "업데이트 내역" });
    const closeButton = within(dialog).getByRole("button", { name: "업데이트 내역 닫기" });
    const untabbableLink = document.createElement("a");
    untabbableLink.href = "#ignored-update-link";
    untabbableLink.tabIndex = -1;
    untabbableLink.textContent = "탭 제외 링크";
    const hiddenButton = document.createElement("button");
    hiddenButton.type = "button";
    hiddenButton.style.display = "none";
    hiddenButton.textContent = "숨김 버튼";
    closeButton.after(untabbableLink, hiddenButton);

    expect(untabbableLink).toHaveAttribute("tabindex", "-1");
    expect(hiddenButton).not.toBeVisible();
    expect(closeButton).toHaveFocus();

    await user.tab();
    expect(closeButton).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(document.body);

    closeButton.focus();
    await user.tab({ shift: true });
    expect(closeButton).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("shows Korean teacher-room controls and accurately labels the same-browser demo transport", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByText("교사 도구"));

    expect(screen.getByRole("heading", { name: "협업 연표" })).toBeInTheDocument();
    expect(screen.getByText("이 브라우저에서 시연")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "방 만들기" })).toBeInTheDocument();
    expect(screen.getByLabelText("참여 코드")).toHaveAttribute("maxLength", String(ROOM_CODE_LENGTH));
    expect(screen.getByRole("button", { name: "참여" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("참여 코드"), "ab10io23cd");
    expect(screen.getByLabelText("참여 코드")).toHaveValue("AB23CD");
    expect(screen.getByRole("button", { name: "참여" })).toBeEnabled();
  });

  it("keeps reserved Broadcast IDs out of App state and avoids duplicate default keys", async () => {
    const user = userEvent.setup();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<App />);

    await user.click(screen.getByText("교사 도구"));
    await user.click(screen.getByRole("button", { name: "방 만들기" }));
    const roomCode = screen.getByText("방 코드", { selector: "span" }).parentElement?.querySelector("strong")?.textContent;
    expect(roomCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    const rogue = new AppTestBroadcastChannel(`history-timeline-room:${roomCode}`);
    rogue.postMessage({
      type: "event-operation",
      senderId: "older-client",
      operation: {
        type: "event-upsert",
        opId: "reserved-app-upsert",
        clientId: "older-client",
        updatedAt: 100,
        event: {
          id: "joseon-founded",
          year: 1450,
          title: "기본 ID 충돌 사건",
          description: "이 사건은 App 상태에 들어오면 안 됩니다.",
          source: "user"
        }
      }
    });
    await flushAppBroadcast();

    expect(screen.getAllByRole("button", { name: /조선 건국/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /기본 ID 충돌 사건/ })).not.toBeInTheDocument();
    expect(consoleError.mock.calls.flat().join(" ")).not.toMatch(/same key|duplicate key/i);
    rogue.close();
  });

  it("resets filtered editing state once when joining a replacing room", async () => {
    const user = userEvent.setup();
    const localEvent = {
      id: "local-editing",
      year: 1450,
      title: "교체 전 편집 사건",
      description: "방 참여 전에 편집하던 사건입니다.",
      source: "user" as const
    };
    const roomEvent = {
      id: "room-event",
      year: 1451,
      title: "협업방 사건",
      description: "방 참여 뒤 선택하고 보여 줄 사건입니다.",
      source: "user" as const
    };
    localStorage.setItem(USER_EVENTS_STORAGE_KEY, JSON.stringify({ version: 2, events: [localEvent] }));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const teacher = createBroadcastTransport({
      BroadcastChannel: AppTestBroadcastChannel,
      clientId: "app-room-teacher",
      codeGenerator: () => "AP23JN"
    });
    await teacher.createRoom([roomEvent]);
    const { unmount } = render(<App />);

    await user.click(screen.getByRole("button", { name: /교체 전 편집 사건/ }));
    await user.click(screen.getByRole("button", { name: "사건 수정" }));
    await user.clear(screen.getByLabelText("사건 이름"));
    await user.type(screen.getByLabelText("사건 이름"), "저장되면 안 되는 편집값");
    await user.type(screen.getByLabelText("사건 검색"), "없는 사건");
    await user.selectOptions(screen.getByLabelText("연표 카테고리"), "전쟁");
    await user.click(screen.getByText("교사 도구"));
    await user.type(screen.getByLabelText("참여 코드"), "AP23JN");
    await user.click(screen.getByRole("button", { name: "참여" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "협업방 연표로 바뀌어 편집 중인 사건을 취소했습니다."
    );
    expect(screen.getByRole("tab", { name: "연표" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("사건 검색")).toHaveValue("");
    expect(screen.getByLabelText("연표 카테고리")).toHaveValue("");
    expect(screen.getByRole("heading", { name: "새 사건 추가" })).toBeInTheDocument();
    expect(screen.getByLabelText("사건 이름")).toHaveValue("");
    const roomCard = screen.getByRole("button", { name: /협업방 사건/ });
    await waitFor(() => expect(roomCard).toHaveFocus());
    expect(screen.queryByRole("button", { name: /교체 전 편집 사건/ })).not.toBeInTheDocument();

    unmount();
    teacher.leave();
  });

  it("cancels a connected edit when a remote participant deletes that event", async () => {
    const user = userEvent.setup();
    const localEvent = {
      id: "remote-delete-editing",
      year: 1450,
      title: "원격 삭제 예정 사건",
      description: "편집 도중 다른 참여자가 삭제합니다.",
      source: "user" as const
    };
    localStorage.setItem(USER_EVENTS_STORAGE_KEY, JSON.stringify({ version: 2, events: [localEvent] }));
    render(<App />);

    await user.click(screen.getByText("교사 도구"));
    await user.click(screen.getByRole("button", { name: "방 만들기" }));
    const roomCode = screen.getByText("방 코드", { selector: "span" }).parentElement?.querySelector("strong")?.textContent;
    expect(roomCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    await user.click(screen.getByRole("button", { name: /원격 삭제 예정 사건/ }));
    await user.click(screen.getByRole("button", { name: "사건 수정" }));
    await user.clear(screen.getByLabelText("사건 이름"));
    await user.type(screen.getByLabelText("사건 이름"), "삭제 뒤 저장되면 안 되는 값");

    const rogue = new AppTestBroadcastChannel(`history-timeline-room:${roomCode}`);
    rogue.postMessage({
      type: "event-operation",
      senderId: "remote-participant",
      operation: {
        type: "event-delete",
        opId: "remote-delete",
        clientId: "remote-participant",
        updatedAt: 100,
        eventId: localEvent.id
      }
    });
    await flushAppBroadcast();

    expect(screen.getByRole("status")).toHaveTextContent(
      "편집하던 사건이 협업 연표에서 없어져 편집을 취소했습니다."
    );
    expect(screen.getByRole("heading", { name: "새 사건 추가" })).toBeInTheDocument();
    expect(screen.getByLabelText("사건 이름")).toHaveValue("");
    expect(screen.queryByRole("button", { name: /원격 삭제 예정 사건/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "사건 추가" }));
    expect(within(screen.getByRole("form", { name: "역사 사건 추가" })).getByRole("alert")).toHaveTextContent(
      /1300년부터 1700년 사이/
    );
    expect(screen.queryByText(/사건을 수정했습니다/)).not.toBeInTheDocument();
    rogue.close();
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

  it("announces image processing, marks the media busy, and blocks form submission until completion", async () => {
    const user = userEvent.setup();
    const compression = createDeferred<Awaited<ReturnType<typeof compressImageFile>>>();
    vi.mocked(compressImageFile).mockReturnValue(compression.promise);
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "처리 중 사건");
    await user.type(screen.getByLabelText("설명"), "압축 중에는 제출되면 안 됩니다.");
    await user.click(screen.getByText("모둠·이미지 추가 정보"));
    await user.upload(
      screen.getByLabelText("이미지 파일 선택"),
      new File(["image"], "pending.png", { type: "image/png" })
    );

    const form = screen.getByRole("form", { name: "역사 사건 추가" });
    const mediaRegion = screen.getByRole("group", { name: "사건 이미지" });
    const submitButton = screen.getByRole("button", { name: "사건 추가" });
    expect(mediaRegion).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status", { name: "이미지 처리 상태" })).toHaveTextContent("이미지 처리 중…");
    expect(submitButton).toBeDisabled();
    expect(submitButton).toHaveAttribute("aria-disabled", "true");

    fireEvent.submit(form);
    expect(screen.queryByRole("button", { name: /처리 중 사건/ })).not.toBeInTheDocument();

    await act(async () => {
      compression.resolve({ ok: true, value: "data:image/webp;base64,UklGRg==" });
      await compression.promise;
    });

    expect(mediaRegion).toHaveAttribute("aria-busy", "false");
    expect(submitButton).toBeEnabled();
    expect(submitButton).toHaveAttribute("aria-disabled", "false");
    expect(screen.getByRole("status", { name: "이미지 처리 상태" })).toHaveTextContent(
      "이미지를 준비했습니다."
    );
  });

  it("restores submission and busy state after image processing fails", async () => {
    const user = userEvent.setup();
    const compression = createDeferred<Awaited<ReturnType<typeof compressImageFile>>>();
    vi.mocked(compressImageFile).mockReturnValue(compression.promise);
    render(<App />);

    await user.click(screen.getByText("모둠·이미지 추가 정보"));
    await user.upload(
      screen.getByLabelText("이미지 파일 선택"),
      new File(["image"], "broken.png", { type: "image/png" })
    );

    await act(async () => {
      compression.resolve({ ok: false, message: "이미지를 처리하지 못했습니다. 다른 파일을 선택해 주세요." });
      await compression.promise;
    });

    expect(screen.getByRole("group", { name: "사건 이미지" })).toHaveAttribute("aria-busy", "false");
    expect(screen.getByRole("button", { name: "사건 추가" })).toBeEnabled();
    expect(screen.getByRole("status", { name: "이미지 처리 상태" })).toHaveTextContent(
      "이미지를 처리하지 못했습니다. 다른 파일을 선택해 주세요."
    );
  });

  it("ignores a delayed upload after cancelling an edit and resetting the form", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.type(screen.getByLabelText("연도"), "1450");
    await user.type(screen.getByLabelText("사건 이름"), "편집 전 사건");
    await user.type(screen.getByLabelText("설명"), "편집 취소 경합을 확인합니다.");
    await user.click(screen.getByRole("button", { name: "사건 추가" }));
    await user.click(screen.getByRole("button", { name: /편집 전 사건/ }));
    await user.click(screen.getByRole("button", { name: "사건 수정" }));

    const compression = createDeferred<Awaited<ReturnType<typeof compressImageFile>>>();
    vi.mocked(compressImageFile).mockReturnValue(compression.promise);
    await user.click(screen.getByText("모둠·이미지 추가 정보"));
    await user.upload(
      screen.getByLabelText("이미지 파일 선택"),
      new File(["image"], "late.png", { type: "image/png" })
    );
    await user.click(screen.getByRole("button", { name: "입력 취소" }));

    await act(async () => {
      compression.resolve({ ok: true, value: "data:image/webp;base64,TEFURQ==" });
      await compression.promise;
    });

    expect(screen.getByRole("heading", { name: "새 사건 추가" })).toBeInTheDocument();
    expect(screen.getByLabelText("이미지 URL 선택")).toHaveValue("");
    expect(screen.queryByAltText("선택한 이미지 미리보기")).not.toBeInTheDocument();
    expect(screen.queryByText("이미지를 준비했습니다.")).not.toBeInTheDocument();
  });

  it("keeps the newest upload when an older compression finishes last", async () => {
    const user = userEvent.setup();
    const firstCompression = createDeferred<Awaited<ReturnType<typeof compressImageFile>>>();
    const secondCompression = createDeferred<Awaited<ReturnType<typeof compressImageFile>>>();
    vi.mocked(compressImageFile)
      .mockReturnValueOnce(firstCompression.promise)
      .mockReturnValueOnce(secondCompression.promise);
    render(<App />);

    await user.click(screen.getByText("모둠·이미지 추가 정보"));
    const fileInput = screen.getByLabelText("이미지 파일 선택");
    await user.upload(fileInput, new File(["first"], "first.png", { type: "image/png" }));
    await user.upload(fileInput, new File(["second"], "second.png", { type: "image/png" }));

    await act(async () => {
      secondCompression.resolve({ ok: true, value: "data:image/webp;base64,U0VDT05E" });
      await secondCompression.promise;
    });
    expect(screen.getByAltText("선택한 이미지 미리보기")).toHaveAttribute(
      "src",
      "data:image/webp;base64,U0VDT05E"
    );

    await act(async () => {
      firstCompression.resolve({ ok: true, value: "data:image/webp;base64,RklSU1Q=" });
      await firstCompression.promise;
    });
    expect(screen.getByAltText("선택한 이미지 미리보기")).toHaveAttribute(
      "src",
      "data:image/webp;base64,U0VDT05E"
    );
  });

  it("does not restore a pending upload after the current image is removed", async () => {
    const user = userEvent.setup();
    const compression = createDeferred<Awaited<ReturnType<typeof compressImageFile>>>();
    vi.mocked(compressImageFile).mockReturnValue(compression.promise);
    render(<App />);

    await user.click(screen.getByText("모둠·이미지 추가 정보"));
    await user.type(screen.getByLabelText("이미지 URL 선택"), "https://example.com/current.jpg");
    await user.upload(
      screen.getByLabelText("이미지 파일 선택"),
      new File(["replacement"], "replacement.png", { type: "image/png" })
    );
    await user.click(screen.getByRole("button", { name: "이미지 제거" }));

    await act(async () => {
      compression.resolve({ ok: true, value: "data:image/webp;base64,TEFURQ==" });
      await compression.promise;
    });

    expect(screen.getByLabelText("이미지 URL 선택")).toHaveValue("");
    expect(screen.queryByAltText("선택한 이미지 미리보기")).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: "이미지 처리 상태" })).toHaveTextContent(
      "이미지를 제거했습니다."
    );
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

  it("preserves an invalid stored raster envelope on initial render without restoring its events", () => {
    const raw = JSON.stringify({
      version: 2,
      events: [
        {
          id: "unsafe-image-event",
          year: 1450,
          title: "복원되면 안 되는 사건",
          description: "GIF 데이터 URL은 손상 저장으로 처리합니다.",
          imageUrl: "data:image/gif;base64,R0lGODlhAQABAIAAAAUEBA==",
          source: "user"
        }
      ]
    });
    localStorage.setItem(USER_EVENTS_STORAGE_KEY, raw);

    render(<App />);

    expect(screen.getByRole("alert")).toHaveTextContent("저장된 학생 추가 사건을 읽지 못했습니다");
    expect(screen.queryByRole("button", { name: /복원되면 안 되는 사건/ })).not.toBeInTheDocument();
    expect(localStorage.getItem(USER_EVENTS_STORAGE_KEY)).toBe(raw);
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

  it("renders a new image after a failed source is replaced", () => {
    const { rerender } = render(
      <EventImage src="https://example.com/missing.jpg" alt="첫 이미지" loading="lazy" />
    );
    fireEvent.error(screen.getByAltText("첫 이미지"));
    expect(screen.getByText("史")).toBeInTheDocument();

    rerender(<EventImage src="https://example.com/valid.jpg" alt="새 이미지" loading="lazy" />);

    expect(screen.getByAltText("새 이미지")).toHaveAttribute("src", "https://example.com/valid.jpg");
  });
});
