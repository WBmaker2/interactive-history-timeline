import { useEffect, useMemo, useRef, useState } from "react";
import { ClassSummary } from "./components/ClassSummary";
import { CollaborationPanel } from "./components/CollaborationPanel";
import { EventDetailPanel } from "./components/EventDetailPanel";
import { EventForm } from "./components/EventForm";
import { MobileWorkspaceNav, type MobileWorkspaceTab } from "./components/MobileWorkspaceNav";
import { StatusToast } from "./components/StatusToast";
import { Timeline } from "./components/Timeline";
import { Toolbar } from "./components/Toolbar";
import { UpdateHistory } from "./components/UpdateHistory";
import { defaultEvents } from "./data/defaultEvents";
import { buildStarterLessonPayload, getStarterLessonPacks } from "./lib/lessonPack";
import { createUserEvent, parseImportedEvents, sortEvents } from "./lib/timeline";
import { filterTimelineEvents, type TimelineFilters } from "./lib/timelineView";
import { buildExportPayload, loadSavedState, saveEvents, saveViewMode } from "./lib/storage";
import { useCollaboration } from "./collaboration/useCollaboration";
import type { EventInput, ExportPayload, UserTimelineEvent, ViewMode } from "./types";
import { DEFAULT_EVENT_IDS as RESERVED_DEFAULT_EVENT_IDS } from "../shared/defaultEventIds.mjs";

type ToolMessage = {
  tone: "success" | "neutral" | "error";
  text: string;
};
const DEFAULT_EVENT_IDS = new Set<string>(RESERVED_DEFAULT_EVENT_IDS);
const EMPTY_TIMELINE_FILTERS: TimelineFilters = { query: "", groupName: "", category: "" };

export default function App() {
  const starterPacks = useMemo(() => getStarterLessonPacks(), []);
  const [starterPackId, setStarterPackId] = useState(() => {
    return starterPacks[0]?.id ?? "joseon-foundation";
  });
  const [initialSavedState] = useState(() => loadSavedState());
  const [userEvents, setUserEvents] = useState<UserTimelineEvent[]>(initialSavedState.events);
  const [viewMode, setViewMode] = useState<ViewMode>(initialSavedState.viewMode);
  const [timelineFilters, setTimelineFilters] = useState<TimelineFilters>(EMPTY_TIMELINE_FILTERS);
  const [selectedEventId, setSelectedEventId] = useState<string>(defaultEvents[0]?.id ?? "");
  const [formError, setFormError] = useState("");
  const [toolMessage, setToolMessage] = useState<ToolMessage | null>(null);
  const [persistenceWarning, setPersistenceWarning] = useState<"corrupt-events" | "write-failed" | null>(
    initialSavedState.loadWarning ?? null
  );
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<MobileWorkspaceTab>("input");
  const [isUpdateHistoryOpen, setIsUpdateHistoryOpen] = useState(false);
  const [focusTarget, setFocusTarget] = useState<MobileWorkspaceTab | null>(null);
  const [formResetVersion, setFormResetVersion] = useState(0);
  const [eventsSaveRequestVersion, setEventsSaveRequestVersion] = useState(0);
  const eventsSaveRequestedRef = useRef(false);
  const yearInputRef = useRef<HTMLInputElement | null>(null);
  const timelinePanelRef = useRef<HTMLDivElement | null>(null);
  const detailPanelRef = useRef<HTMLDivElement | null>(null);
  const collaboration = useCollaboration({
    userEvents,
    setUserEvents,
    onPersistenceRequest: requestEventsSave,
    onInitialRoomReplace: handleInitialRoomReplace
  });

  const events = useMemo(() => sortEvents([...defaultEvents, ...userEvents]), [userEvents]);
  const filteredTimelineEvents = useMemo(
    () => filterTimelineEvents(events, timelineFilters),
    [events, timelineFilters]
  );
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? events[0];
  const editingEvent = editingEventId ? userEvents.find((event) => event.id === editingEventId) : null;
  const editingInput = useMemo(() => buildEditableInput(editingEvent), [editingEvent]);
  const formResetKey = `${editingEventId ?? "add"}:${formResetVersion}`;

  useEffect(() => {
    if (selectedEventId && !events.some((event) => event.id === selectedEventId)) {
      setSelectedEventId(defaultEvents[0]?.id ?? "");
    }
  }, [events, selectedEventId]);

  useEffect(() => {
    if (!editingEventId || userEvents.some((event) => event.id === editingEventId)) {
      return;
    }

    setEditingEventId(null);
    setFormError("");
    setFormResetVersion((version) => version + 1);
    setToolMessage({
      tone: "neutral",
      text: "편집하던 사건이 협업 연표에서 없어져 편집을 취소했습니다."
    });
  }, [editingEventId, userEvents]);

  useEffect(() => {
    if (!eventsSaveRequestedRef.current) {
      return;
    }

    eventsSaveRequestedRef.current = false;
    const result = saveEvents(userEvents);
    if (!result.ok) {
      setPersistenceWarning(result.reason);
    }
  }, [eventsSaveRequestVersion, userEvents]);

  useEffect(() => {
    saveViewMode(viewMode);
  }, [viewMode]);

  useEffect(() => {
    if (!focusTarget) {
      return;
    }

    if (focusTarget === "input") {
      yearInputRef.current?.focus();
    }

    if (focusTarget === "timeline") {
      timelinePanelRef.current?.querySelector<HTMLButtonElement>(".timeline-card[data-selected='true']")?.focus();
    }

    if (focusTarget === "detail") {
      const heading = detailPanelRef.current?.querySelector<HTMLHeadingElement>("h2");
      if (heading) {
        heading.tabIndex = -1;
        heading.focus();
      }
    }

    setFocusTarget(null);
  }, [focusTarget, selectedEventId]);

  function requestEventsSave() {
    eventsSaveRequestedRef.current = true;
    setEventsSaveRequestVersion((version) => version + 1);
  }

  function handleSubmitEvent(input: EventInput): boolean {
    if (editingEventId && !userEvents.some((event) => event.id === editingEventId)) {
      setEditingEventId(null);
      setFormError("");
      setFormResetVersion((version) => version + 1);
      setToolMessage({
        tone: "neutral",
        text: "편집하던 사건이 협업 연표에서 없어져 편집을 취소했습니다."
      });
      return false;
    }

    const result = createUserEvent(input);

    if (!result.ok) {
      setFormError(result.message);
      return false;
    }

    if (editingEventId) {
      setUserEvents((current) =>
        sortEvents(
          current.map((event) =>
            event.id === editingEventId
              ? {
                  ...event,
                  ...result.value,
                  id: editingEventId
                }
              : event
          )
        )
      );

      setSelectedEventId(editingEventId);
      setEditingEventId(null);
      setFormError("");
      setToolMessage({ tone: "success", text: `${result.value.title} 사건을 수정했습니다.` });
      requestEventsSave();
      return true;
    }

    setUserEvents((current) => sortEvents([...current, result.value]));
    setSelectedEventId(result.value.id);
    setTimelineFilters(EMPTY_TIMELINE_FILTERS);
    setActiveWorkspaceTab("timeline");
    setFocusTarget("timeline");
    setFormError("");
    setToolMessage({ tone: "success", text: `${result.value.title} 사건을 연표에 추가했습니다.` });
    requestEventsSave();
    return true;
  }

  function handleEdit(eventId: string) {
    const eventToEdit = userEvents.find((event) => event.id === eventId);
    if (eventToEdit) {
      setEditingEventId(eventId);
      setFormError("");
      setToolMessage(null);
      setActiveWorkspaceTab("input");
      setFocusTarget("input");
    }
  }

  function handleCancelEdit() {
    setEditingEventId(null);
    setFormError("");
  }

  function handleInitialRoomReplace(roomEvents: UserTimelineEvent[]) {
    const wasEditing = editingEventId !== null;
    setEditingEventId(null);
    setFormError("");
    setFormResetVersion((version) => version + 1);
    setTimelineFilters(EMPTY_TIMELINE_FILTERS);
    setSelectedEventId(roomEvents[0]?.id ?? defaultEvents[0]?.id ?? "");
    setActiveWorkspaceTab("timeline");
    setFocusTarget("timeline");
    setToolMessage({
      tone: "neutral",
      text: wasEditing
        ? "협업방 연표로 바뀌어 편집 중인 사건을 취소했습니다."
        : "협업방 연표를 불러왔습니다."
    });
  }

  function handleDelete(eventId: string) {
    if (!userEvents.some((event) => event.id === eventId)) {
      setToolMessage({ tone: "error", text: "학생 추가 사건만 삭제할 수 있습니다." });
      return;
    }

    const selectedIndex = events.findIndex((event) => event.id === eventId);

    if (!window.confirm("정말 이 학생 추가 사건을 삭제할까요?")) {
      setToolMessage({ tone: "success", text: "삭제를 취소했습니다." });
      return;
    }

    const nextUserEvents = userEvents.filter((event) => event.id !== eventId);
    const nextEvents = sortEvents([...defaultEvents, ...nextUserEvents]);
    const nextSelectedEvent = nextEvents[selectedIndex] ?? defaultEvents[0] ?? nextEvents[0];

    setUserEvents(nextUserEvents);
    setEditingEventId(null);
    setSelectedEventId(nextSelectedEvent?.id ?? defaultEvents[0]?.id ?? "");
    setToolMessage({ tone: "success", text: "선택한 사건을 삭제했습니다." });
    requestEventsSave();
  }

  function buildEditableInput(event?: UserTimelineEvent | null): EventInput {
    if (!event) {
      return {
        year: "",
        title: "",
        description: "",
        imageUrl: "",
        groupName: "",
        groupColor: "blue",
        category: ""
      };
    }

    return {
      year: String(event.year),
      title: event.title,
      description: event.description,
      imageUrl: event.imageUrl ?? "",
      groupName: event.groupName ?? "",
      groupColor: event.groupColor ?? "blue",
      category: event.category ?? ""
    };
  }

  async function handleImportFile(file: File) {
    try {
      const text = await file.text();
      const result = parseImportedEvents(text, DEFAULT_EVENT_IDS);

      if (!result.ok) {
        setToolMessage({ tone: "error", text: result.message });
        return;
      }

      if (userEvents.length > 0) {
        const confirmed = window.confirm("가져온 JSON으로 학생 추가 사건을 바꿀까요?");
        if (!confirmed) {
          setToolMessage({ tone: "success", text: "가져오기를 취소했습니다." });
          return;
        }
      }

      setEditingEventId(null);
      setFormResetVersion((version) => version + 1);
      setUserEvents(result.value);
      setSelectedEventId(result.value[0]?.id ?? defaultEvents[0]?.id ?? "");
      setTimelineFilters(EMPTY_TIMELINE_FILTERS);
      setActiveWorkspaceTab("timeline");
      setFocusTarget("timeline");
      setToolMessage({ tone: "success", text: `${result.value.length}개의 사건을 가져왔습니다.` });
      requestEventsSave();
    } catch {
      setToolMessage({ tone: "error", text: "JSON 파일을 읽을 수 없습니다. 파일을 다시 확인해 주세요." });
    }
  }

  function handleExport() {
    const payload = buildExportPayload(userEvents);
    downloadJsonPayload(payload, `history-timeline-${new Date().toISOString().slice(0, 10)}.json`);
    setToolMessage({ tone: "success", text: "우리 반 연표 JSON 파일을 내보냈습니다." });
  }

  function handleExportStarter() {
    downloadJsonPayload(buildStarterLessonPayload(starterPackId), "history-timeline-starter.json");
    setToolMessage({ tone: "success", text: "예시 JSON 파일을 준비했습니다." });
  }

  function handleApplyStarter(packId: string) {
    const pack = starterPacks.find((candidate) => candidate.id === packId) ?? starterPacks[0];
    if (!pack) {
      setToolMessage({ tone: "error", text: "적용할 예시 수업팩을 찾을 수 없습니다." });
      return;
    }

    if (userEvents.length > 0 && !window.confirm("예시 수업팩으로 학생 추가 사건을 바꿀까요?")) {
      setToolMessage({ tone: "neutral", text: "예시 수업팩 적용을 취소했습니다." });
      return;
    }

    const nextUserEvents = sortEvents([...pack.events]) as UserTimelineEvent[];
    setUserEvents(nextUserEvents);
    setEditingEventId(null);
    setFormResetVersion((version) => version + 1);
    setSelectedEventId(nextUserEvents[0]?.id ?? defaultEvents[0]?.id ?? "");
    setTimelineFilters(EMPTY_TIMELINE_FILTERS);
    setActiveWorkspaceTab("timeline");
    setFocusTarget("timeline");
    setToolMessage({ tone: "success", text: "예시 수업팩을 연표에 적용했습니다." });
    requestEventsSave();
  }

  function downloadJsonPayload(payload: ExportPayload, filename: string) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleReset() {
    if (userEvents.length === 0) {
      setEditingEventId(null);
      setViewMode("horizontal");
      setSelectedEventId(defaultEvents[0]?.id ?? "");
      setFormError("");
      setFormResetVersion((version) => version + 1);
      setToolMessage({ tone: "success", text: "초기화할 학생 추가 사건이 없습니다." });
      requestEventsSave();
      return;
    }

    const confirmed = window.confirm("학생이 추가한 사건을 모두 지울까요?");
    if (!confirmed) {
      setToolMessage({ tone: "success", text: "초기화를 취소했습니다." });
      return;
    }

    setUserEvents([]);
    setEditingEventId(null);
    setViewMode("horizontal");
    setSelectedEventId(defaultEvents[0]?.id ?? "");
    setFormError("");
    setFormResetVersion((version) => version + 1);
    setToolMessage({ tone: "success", text: "학생이 추가한 사건을 초기화했습니다." });
    requestEventsSave();
  }

  function handleSelectEvent(eventId: string) {
    setSelectedEventId(eventId);
    setEditingEventId(null);
    setActiveWorkspaceTab("detail");
    setFocusTarget("detail");
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="app-header-copy">
          <p className="eyebrow">5~6학년 사회 역사</p>
          <h1>타임머신 슝슝 우리 반 디지털 역사 연표</h1>
          <p className="header-copy">
            조선의 건국부터 병자호란까지 주요 사건을 살펴보고, 모둠에서 조사한 사건을 직접 더해
            보세요.
          </p>
          <div className="header-utilities">
            <button className="update-history-trigger" type="button" onClick={() => setIsUpdateHistoryOpen(true)}>
              업데이트 내역
            </button>
          </div>
        </div>
        <Toolbar
          starterPackId={starterPackId}
          starterPacks={starterPacks}
          onStarterPackChange={setStarterPackId}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onExportStarter={handleExportStarter}
          onApplyStarter={handleApplyStarter}
          onExport={handleExport}
          onImportFile={handleImportFile}
          onReset={handleReset}
          collaborationPanel={<CollaborationPanel {...collaboration} />}
        />
        <MobileWorkspaceNav activeTab={activeWorkspaceTab} onTabChange={setActiveWorkspaceTab} />
      </header>

      <UpdateHistory isOpen={isUpdateHistoryOpen} onRequestClose={() => setIsUpdateHistoryOpen(false)} />

      <ClassSummary events={events} selectedEvent={selectedEvent} userEventCount={userEvents.length} />

      {persistenceWarning ? (
        <p className="tool-message error" role="alert">
          {persistenceWarning === "corrupt-events"
            ? "저장된 학생 추가 사건을 읽지 못했습니다. 현재 연표는 JSON 내보내기로 백업해 주세요."
            : "브라우저에 학생 추가 사건을 저장하지 못했습니다. 현재 연표는 JSON 내보내기로 백업해 주세요."}
        </p>
      ) : null}

      {toolMessage ? <StatusToast tone={toolMessage.tone} message={toolMessage.text} onDismiss={() => setToolMessage(null)} /> : null}

      <div className="workspace-grid">
        <div id="workspace-input" className="workspace-panel" role="tabpanel" aria-labelledby="workspace-tab-input" data-active={activeWorkspaceTab === "input"}>
          <EventForm
            errorMessage={formError}
            initialInput={editingInput}
            resetKey={formResetKey}
            mode={editingEventId ? "edit" : "add"}
            onCancel={editingEventId ? handleCancelEdit : undefined}
            onSubmit={handleSubmitEvent}
            yearInputRef={yearInputRef}
          />
        </div>
        <div id="workspace-timeline" ref={timelinePanelRef} className="workspace-panel" role="tabpanel" aria-labelledby="workspace-tab-timeline" data-active={activeWorkspaceTab === "timeline"}>
          <Timeline
            events={filteredTimelineEvents}
            filterOptionsEvents={events}
            filters={timelineFilters}
            selectedEventId={selectedEvent?.id ?? ""}
            viewMode={viewMode}
            onFiltersChange={setTimelineFilters}
            onSelectEvent={handleSelectEvent}
          />
        </div>
        <div id="workspace-detail" ref={detailPanelRef} className="workspace-panel" role="tabpanel" aria-labelledby="workspace-tab-detail" data-active={activeWorkspaceTab === "detail"}>
          <EventDetailPanel
            event={selectedEvent}
            onEdit={selectedEvent?.source === "user" ? () => handleEdit(selectedEvent.id) : undefined}
            onDelete={selectedEvent?.source === "user" ? () => handleDelete(selectedEvent.id) : undefined}
          />
        </div>
      </div>
    </main>
  );
}
