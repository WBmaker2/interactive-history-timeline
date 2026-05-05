import type { EventInput, GroupColor, Result, TimelineEvent, UserTimelineEvent } from "../types";

const ALLOWED_GROUP_COLORS: GroupColor[] = ["blue", "green", "amber", "rose", "violet", "slate"];

type ValidatedEventInput = {
  year: number;
  title: string;
  description: string;
  imageUrl?: string;
  groupName?: string;
  groupColor: GroupColor;
  category?: string;
};

export function sortEvents<T extends TimelineEvent>(events: T[]): T[] {
  return [...events].sort((a, b) => {
    if (a.year !== b.year) {
      return a.year - b.year;
    }

    const titleOrder = a.title.localeCompare(b.title, "ko");
    if (titleOrder !== 0) {
      return titleOrder;
    }

    return a.id.localeCompare(b.id);
  });
}

export function validateEventInput(input: EventInput): Result<ValidatedEventInput> {
  const title = input.title.trim();
  const description = input.description.trim();
  const imageUrl = input.imageUrl.trim();
  const groupName = typeof input.groupName === "string" ? input.groupName.trim() : "";
  const category = typeof input.category === "string" ? input.category.trim() : "";
  const year = Number(input.year);
  const groupColor = normalizeGroupColor(input.groupColor);

  if (!Number.isInteger(year)) {
    return { ok: false, message: "연도는 숫자로 입력해 주세요." };
  }

  if (year < 1300 || year > 1700) {
    return { ok: false, message: "조선 전기 흐름에 맞게 1300년부터 1700년 사이로 입력해 주세요." };
  }

  if (!title) {
    return { ok: false, message: "사건 이름을 입력해 주세요." };
  }

  if (!description) {
    return { ok: false, message: "사건 설명을 입력해 주세요." };
  }

  if (imageUrl && !isHttpUrl(imageUrl)) {
    return { ok: false, message: "이미지 URL은 http 또는 https 주소로 입력해 주세요." };
  }

  return {
    ok: true,
    value: {
      year,
      title,
      description,
      groupName: groupName || undefined,
      groupColor,
      category: category || undefined,
      ...(imageUrl ? { imageUrl } : {})
    }
  };
}

export function createUserEvent(input: EventInput): Result<UserTimelineEvent> {
  const validation = validateEventInput(input);

  if (!validation.ok) {
    return validation;
  }

  return {
    ok: true,
    value: {
      id: createId(),
      ...validation.value,
      source: "user"
    }
  };
}

export function parseImportedEvents(text: string): Result<UserTimelineEvent[]> {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, message: "JSON 파일을 읽을 수 없습니다. 파일 형식을 확인해 주세요." };
  }

  const maybeEvents = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray((parsed as { events?: unknown }).events)
      ? (parsed as { events: unknown[] }).events
      : null;

  if (!maybeEvents) {
    return { ok: false, message: "가져올 사건 목록을 찾지 못했습니다." };
  }

  const events: UserTimelineEvent[] = [];

  for (const event of maybeEvents) {
    const normalized = normalizeImportedEvent(event);
    if (!normalized.ok) {
      return normalized;
    }

    events.push(normalized.value);
  }

  return { ok: true, value: sortEvents(events) };
}

function normalizeImportedEvent(event: unknown): Result<UserTimelineEvent> {
  if (!isRecord(event)) {
    return { ok: false, message: "사건 데이터 형식이 올바르지 않습니다." };
  }

  const year = Number(event.year);
  const title = typeof event.title === "string" ? event.title.trim() : "";
  const description = typeof event.description === "string" ? event.description.trim() : "";
  const imageUrl = typeof event.imageUrl === "string" ? event.imageUrl.trim() : "";
  const category = typeof event.category === "string" ? event.category.trim() : "";
  const groupName = typeof event.groupName === "string" ? event.groupName.trim() : "";
  const groupColor = normalizeGroupColor(event.groupColor);

  const validation = validateEventInput({
    year: String(year),
    title,
    description,
    imageUrl,
    groupName,
    groupColor,
    category
  });

  if (!validation.ok) {
    return validation;
  }

  return {
    ok: true,
    value: {
      id: typeof event.id === "string" && event.id.trim() ? event.id.trim() : createId(),
      ...validation.value,
      ...(category ? { category } : {}),
      ...(groupName ? { groupName } : {}),
      ...(groupColor ? { groupColor } : {}),
      source: "user"
    }
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isGroupColor(value: string): value is GroupColor {
  return (ALLOWED_GROUP_COLORS as readonly string[]).includes(value);
}

function normalizeGroupColor(value: unknown): GroupColor {
  if (typeof value === "string") {
    const color = value.trim().toLowerCase();
    if (isGroupColor(color)) {
      return color;
    }
  }

  return "blue";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `event-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
