import { useEffect, useMemo, useState } from "react";
import { EventDetailPanel } from "./components/EventDetailPanel";
import { EventForm } from "./components/EventForm";
import { Timeline } from "./components/Timeline";
import { Toolbar } from "./components/Toolbar";
import { defaultEvents } from "./data/defaultEvents";
import { createUserEvent, sortEvents } from "./lib/timeline";
import { loadSavedState, saveEvents, saveViewMode } from "./lib/storage";
import type { EventInput, UserTimelineEvent, ViewMode } from "./types";

const savedState = loadSavedState();

export default function App() {
  const [userEvents, setUserEvents] = useState<UserTimelineEvent[]>(savedState.events);
  const [viewMode, setViewMode] = useState<ViewMode>(savedState.viewMode);
  const [selectedEventId, setSelectedEventId] = useState<string>(defaultEvents[0]?.id ?? "");
  const [formError, setFormError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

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
    setStatusMessage(`${result.value.title} 사건을 연표에 추가했습니다.`);
    return true;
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
        <Toolbar viewMode={viewMode} onViewModeChange={setViewMode} />
      </header>

      <p className="sr-only" aria-live="polite">
        {statusMessage}
      </p>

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
