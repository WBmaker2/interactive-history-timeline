import type { EventInput, GroupColor, Result, TimelineEvent, UserTimelineEvent } from "../types";
import { MAX_ENCODED_IMAGE_BYTES } from "./imageProcessing";

const ALLOWED_GROUP_COLORS: GroupColor[] = ["blue", "green", "amber", "rose", "violet", "slate"];

export const EXPORT_SCHEMA_VERSION = 2;

export const IMPORT_LIMITS = {
  maxBytes: 1_000_000,
  maxEvents: 200,
  title: 80,
  description: 1_000,
  groupName: 30,
  category: 30,
  imageSource: 300_000
} as const;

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

export function normalizeTimelineEventIds<T extends TimelineEvent>(
  events: readonly T[],
  reservedIds: ReadonlySet<string> = new Set()
): T[] {
  const usedIds = new Set(reservedIds);

  return events.map((event) => {
    const id = normalizeEventId(event.id, usedIds);
    return id === event.id ? event : { ...event, id };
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

  const limitResult = validateFieldLengths({ title, description, groupName, category, imageUrl });
  if (!limitResult.ok) {
    return limitResult;
  }

  if (imageUrl && !isHttpUrl(imageUrl) && !isRasterImageDataUrl(imageUrl)) {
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

export function parseImportedEvents(
  text: string,
  reservedIds: ReadonlySet<string> = new Set()
): Result<UserTimelineEvent[]> {
  if (new TextEncoder().encode(text).byteLength > IMPORT_LIMITS.maxBytes) {
    return { ok: false, message: "가져올 JSON 파일이 너무 큽니다." };
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, message: "JSON 파일을 읽을 수 없습니다. 파일 형식을 확인해 주세요." };
  }

  if (isRecord(parsed) && !Array.isArray(parsed)) {
    if ("app" in parsed && parsed.app !== "interactive-history-timeline") {
      return { ok: false, message: "이 앱에서 만든 JSON 파일만 가져올 수 있습니다." };
    }

    if ("version" in parsed && parsed.version !== 1 && parsed.version !== EXPORT_SCHEMA_VERSION) {
      return { ok: false, message: "지원하지 않는 JSON 파일 버전입니다." };
    }
  }

  const maybeEvents = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.events)
      ? parsed.events
      : null;

  if (!maybeEvents) {
    return { ok: false, message: "가져올 사건 목록을 찾지 못했습니다." };
  }

  if (maybeEvents.length > IMPORT_LIMITS.maxEvents) {
    return { ok: false, message: `한 번에 ${IMPORT_LIMITS.maxEvents}개 이하의 사건만 가져올 수 있습니다.` };
  }

  const events: UserTimelineEvent[] = [];
  const usedIds = new Set(reservedIds);

  for (const event of maybeEvents) {
    const normalized = normalizeImportedEvent(event, usedIds);
    if (!normalized.ok) {
      return normalized;
    }

    events.push(normalized.value);
  }

  return { ok: true, value: sortEvents(events) };
}

function normalizeImportedEvent(event: unknown, usedIds: Set<string>): Result<UserTimelineEvent> {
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
      id: normalizeEventId(event.id, usedIds),
      ...validation.value,
      ...(category ? { category } : {}),
      ...(groupName ? { groupName } : {}),
      ...(groupColor ? { groupColor } : {}),
      source: "user"
    }
  };
}

function validateFieldLengths(fields: {
  title: string;
  description: string;
  groupName: string;
  category: string;
  imageUrl: string;
}): Result<undefined> {
  const limits = [
    [fields.title, IMPORT_LIMITS.title, "사건 이름"],
    [fields.description, IMPORT_LIMITS.description, "사건 설명"],
    [fields.groupName, IMPORT_LIMITS.groupName, "그룹 이름"],
    [fields.category, IMPORT_LIMITS.category, "카테고리"],
    [fields.imageUrl, IMPORT_LIMITS.imageSource, "이미지 주소"]
  ] as const;

  for (const [value, limit, label] of limits) {
    if (value.length > limit) {
      return { ok: false, message: `${label}은(는) ${limit}자 이하로 입력해 주세요.` };
    }
  }

  return { ok: true, value: undefined };
}

function normalizeEventId(value: unknown, usedIds: Set<string>): string {
  const candidate = typeof value === "string" ? value.trim() : "";
  if (candidate && !usedIds.has(candidate)) {
    usedIds.add(candidate);
    return candidate;
  }

  let id = createId();
  while (usedIds.has(id)) {
    id = createId();
  }

  usedIds.add(id);
  return id;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isRasterImageDataUrl(value: string): boolean {
  if (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    return false;
  }

  const base64 = value.split(",", 2)[1] ?? "";
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const encodedBytes = Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
  return encodedBytes <= MAX_ENCODED_IMAGE_BYTES;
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
