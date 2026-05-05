import type { TimelineEvent, UserTimelineEvent } from "../types";
import { defaultEvents } from "../data/defaultEvents";
import { sampleClassEvents } from "../data/sampleClassEvents";
import type { ExportPayload } from "../types";
import { buildExportPayload } from "./storage";
import { sortEvents } from "./timeline";

function toUserTimelineEvents(events: Array<TimelineEvent | UserTimelineEvent>): UserTimelineEvent[] {
  return events.map((event) => ({
    ...event,
    source: "user"
  }));
}

type StarterLessonPackInput = {
  id: string;
  title: string;
  topic: string;
  yearRange: string;
  events: Array<TimelineEvent | UserTimelineEvent>;
};

export type StarterLessonPack = {
  id: string;
  title: string;
  topic: string;
  yearRange: string;
  events: UserTimelineEvent[];
};

function toStarterLessonPack(pack: StarterLessonPackInput): StarterLessonPack {
  return {
    ...pack,
    events: toUserTimelineEvents(pack.events)
  };
}

function defaultEventById(id: string): TimelineEvent | null {
  return defaultEvents.find((event) => event.id === id) ?? null;
}

const STARTER_LESSON_PACKS: StarterLessonPack[] = [
  toStarterLessonPack({
    id: "joseon-foundation",
    title: "조선 건국과 제도 정비",
    topic: "건국과 통치 제도",
    yearRange: "1392-1469",
    events: [
      defaultEventById("joseon-founded"),
      defaultEventById("second-princes-strife"),
      defaultEventById("first-princes-strife"),
      defaultEventById("sejong-enthroned"),
      defaultEventById("hunminjeongeum-published"),
      ...sampleClassEvents
    ].filter((event): event is TimelineEvent => event !== null)
  }),
  toStarterLessonPack({
    id: "culture-science",
    title: "세종 시대 문화와 과학",
    topic: "문화와 과학 기술",
    yearRange: "1420-1446",
    events: [sampleClassEvents[2], sampleClassEvents[0], sampleClassEvents[1]]
  }),
  toStarterLessonPack({
    id: "war-diplomacy",
    title: "전쟁과 외교의 변화",
    topic: "임진왜란부터 병자호란",
    yearRange: "1592-1636",
    events: [
      defaultEventById("byeongja-war"),
      defaultEventById("jeongmyo-war"),
      defaultEventById("imjin-war"),
      defaultEventById("injo-restoration")
    ].filter((event): event is TimelineEvent => event !== null)
  })
];

export function getStarterLessonPacks(): StarterLessonPack[] {
  return STARTER_LESSON_PACKS.map((pack) => ({
    ...pack,
    events: [...pack.events]
  }));
}

export function buildStarterLessonPayload(packId = ""): ExportPayload {
  const normalizedPackId = packId.trim();
  const packs = getStarterLessonPacks();
  const selectedPack =
    packs.find((pack) => pack.id === normalizedPackId) ?? packs[0] ?? { events: [] as UserTimelineEvent[] };

  const eventsByYear = sortEvents([...selectedPack.events]);
  return buildExportPayload(eventsByYear);
}
