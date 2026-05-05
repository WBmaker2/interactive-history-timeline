import { useEffect, useMemo, useState } from "react";
import { ClassSummary } from "./components/ClassSummary";
import { EventDetailPanel } from "./components/EventDetailPanel";
import { EventForm } from "./components/EventForm";
import { Timeline } from "./components/Timeline";
import { Toolbar } from "./components/Toolbar";
import { defaultEvents } from "./data/defaultEvents";
import { buildStarterLessonPayload } from "./lib/lessonPack";
import { createUserEvent, parseImportedEvents, sortEvents } from "./lib/timeline";
import { buildExportPayload, loadSavedState, saveEvents, saveViewMode } from "./lib/storage";
import type { EventInput, ExportPayload, UserTimelineEvent, ViewMode } from "./types";

const savedState = loadSavedState();

type ToolMessage = {
  tone: "success" | "error";
  text: string;
};

export default function App() {
  const [userEvents, setUserEvents] = useState<UserTimelineEvent[]>(savedState.events);
  const [viewMode, setViewMode] = useState<ViewMode>(savedState.viewMode);
  const [selectedEventId, setSelectedEventId] = useState<string>(defaultEvents[0]?.id ?? "");
  const [formError, setFormError] = useState("");
  const [toolMessage, setToolMessage] = useState<ToolMessage | null>(null);

  const events = useMemo(() => sortEvents([...defaultEvents, ...userEvents]), [userEvents]);
  const selectedEvent = events.find((event) => event.id === selectedEventId) ?? events[0];

  useEffect(() => {
    saveEvents(userEvents);
  }, [userEvents]);

  useEffect(() => {
    saveViewMode(viewMode);
  }, [viewMode]);

  function handleAddEvent(input: EventInput): boolean {
    const result = createUserEvent(input);

    if (!result.ok) {
      setFormError(result.message);
      return false;
    }

    setUserEvents((current) => sortEvents([...current, result.value]));
    setSelectedEventId(result.value.id);
    setFormError("");
    setToolMessage({ tone: "success", text: `${result.value.title} 사건을 연표에 추가했습니다.` });
    return true;
  }

  async function handleImportFile(file: File) {
    try {
      const text = await file.text();
      const result = parseImportedEvents(text);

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

      setUserEvents(result.value);
      setSelectedEventId(result.value[0]?.id ?? defaultEvents[0]?.id ?? "");
      setToolMessage({ tone: "success", text: `${result.value.length}개의 사건을 가져왔습니다.` });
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
    downloadJsonPayload(buildStarterLessonPayload(), "history-timeline-starter.json");
    setToolMessage({ tone: "success", text: "예시 JSON 파일을 준비했습니다." });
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
      setToolMessage({ tone: "success", text: "초기화할 학생 추가 사건이 없습니다." });
      return;
    }

    const confirmed = window.confirm("학생이 추가한 사건을 모두 지울까요?");
    if (!confirmed) {
      setToolMessage({ tone: "success", text: "초기화를 취소했습니다." });
      return;
    }

    setUserEvents([]);
    setSelectedEventId(defaultEvents[0]?.id ?? "");
    setToolMessage({ tone: "success", text: "학생이 추가한 사건을 초기화했습니다." });
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">5~6학년 사회 역사</p>
          <h1>타임머신 슝슝 우리 반 디지털 역사 연표</h1>
          <p className="header-copy">
            조선의 건국부터 병자호란까지 주요 사건을 살펴보고, 모둠에서 조사한 사건을 직접 더해
            보세요.
          </p>
        </div>
        <Toolbar
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onExportStarter={handleExportStarter}
          onExport={handleExport}
          onImportFile={handleImportFile}
          onReset={handleReset}
        />
      </header>

      <ClassSummary events={events} selectedEvent={selectedEvent} userEventCount={userEvents.length} />

      {toolMessage ? (
        <p className={`tool-message ${toolMessage.tone}`} role={toolMessage.tone === "error" ? "alert" : "status"}>
          {toolMessage.text}
        </p>
      ) : null}

      <div className="workspace-grid">
        <EventForm errorMessage={formError} onSubmit={handleAddEvent} />
        <Timeline
          events={events}
          selectedEventId={selectedEvent?.id ?? ""}
          viewMode={viewMode}
          onSelectEvent={setSelectedEventId}
        />
        <EventDetailPanel event={selectedEvent} />
      </div>
    </main>
  );
}
