import { isDefaultEventId } from "./defaultEventIds.mjs";

export const COLLABORATION_EVENT_LIMITS = Object.freeze({
  minYear: 1300,
  maxYear: 1700,
  maxEvents: 200,
  maxIdLength: 120,
  maxOperationIdLength: 120,
  maxClientIdLength: 120,
  title: 80,
  description: 1_000,
  groupName: 30,
  category: 30,
  imageSource: 300_000,
  maxEncodedImageBytes: 180 * 1024
});

const ALLOWED_GROUP_COLORS = new Set(["blue", "green", "amber", "rose", "violet", "slate"]);
const RASTER_DATA_URL_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function validateEventList(events) {
  if (!Array.isArray(events)) {
    return invalid("사건 목록 형식이 올바르지 않습니다.");
  }

  if (events.length > COLLABORATION_EVENT_LIMITS.maxEvents) {
    return invalid(`한 번에 ${COLLABORATION_EVENT_LIMITS.maxEvents}개 이하의 사건만 사용할 수 있습니다.`);
  }

  const ids = new Set();
  for (const event of events) {
    const eventResult = validateUserTimelineEvent(event);
    if (!eventResult.ok) {
      return eventResult;
    }

    if (ids.has(event.id)) {
      return invalid("중복된 사건 ID는 사용할 수 없습니다.");
    }
    ids.add(event.id);
  }

  return valid();
}

export function sanitizeEventList(events) {
  const validation = validateEventList(events);
  if (!validation.ok) {
    return validation;
  }

  return { ok: true, value: events.map((event) => sanitizeUserTimelineEvent(event).value) };
}

export function validateUserTimelineEvent(event) {
  if (!isRecord(event)) {
    return invalid("사건 데이터 형식이 올바르지 않습니다.");
  }

  if (!isNonEmptyString(event.id, COLLABORATION_EVENT_LIMITS.maxIdLength)) {
    return invalid("사건 ID 형식이 올바르지 않습니다.");
  }
  if (isDefaultEventId(event.id)) {
    return invalid("기본 사건 ID는 협업 사건에 사용할 수 없습니다.");
  }
  if (!Number.isInteger(event.year) || event.year < COLLABORATION_EVENT_LIMITS.minYear || event.year > COLLABORATION_EVENT_LIMITS.maxYear) {
    return invalid("사건 연도 범위가 올바르지 않습니다.");
  }
  if (!isNonEmptyString(event.title, COLLABORATION_EVENT_LIMITS.title)) {
    return invalid("사건 이름 형식이 올바르지 않습니다.");
  }
  if (!isNonEmptyString(event.description, COLLABORATION_EVENT_LIMITS.description)) {
    return invalid("사건 설명 형식이 올바르지 않습니다.");
  }
  if (event.source !== "user") {
    return invalid("학생 추가 사건만 협업할 수 있습니다.");
  }
  if (event.groupName !== undefined && !isStringWithinLimit(event.groupName, COLLABORATION_EVENT_LIMITS.groupName)) {
    return invalid("그룹 이름 형식이 올바르지 않습니다.");
  }
  if (event.category !== undefined && !isStringWithinLimit(event.category, COLLABORATION_EVENT_LIMITS.category)) {
    return invalid("카테고리 형식이 올바르지 않습니다.");
  }
  if (event.groupColor !== undefined && !ALLOWED_GROUP_COLORS.has(event.groupColor)) {
    return invalid("그룹 색상 형식이 올바르지 않습니다.");
  }
  if (event.imageUrl !== undefined && (!isStringWithinLimit(event.imageUrl, COLLABORATION_EVENT_LIMITS.imageSource) || !isValidImageSource(event.imageUrl))) {
    return invalid("이미지 주소 형식이 올바르지 않습니다.");
  }

  return valid();
}

export function sanitizeUserTimelineEvent(event) {
  const validation = validateUserTimelineEvent(event);
  if (!validation.ok) {
    return validation;
  }

  return {
    ok: true,
    value: {
      id: event.id,
      year: event.year,
      title: event.title,
      description: event.description,
      ...(event.imageUrl !== undefined ? { imageUrl: event.imageUrl } : {}),
      ...(event.groupName !== undefined ? { groupName: event.groupName } : {}),
      ...(event.groupColor !== undefined ? { groupColor: event.groupColor } : {}),
      ...(event.category !== undefined ? { category: event.category } : {}),
      source: "user"
    }
  };
}

export function validateEventOperation(operation) {
  if (!isRecord(operation)) {
    return invalid("협업 작업 형식이 올바르지 않습니다.");
  }
  if (!isNonEmptyString(operation.opId, COLLABORATION_EVENT_LIMITS.maxOperationIdLength)) {
    return invalid("협업 작업 ID 형식이 올바르지 않습니다.");
  }
  if (!isNonEmptyString(operation.clientId, COLLABORATION_EVENT_LIMITS.maxClientIdLength)) {
    return invalid("협업 클라이언트 ID 형식이 올바르지 않습니다.");
  }
  if (!Number.isSafeInteger(operation.updatedAt) || operation.updatedAt < 0) {
    return invalid("협업 작업 시각 형식이 올바르지 않습니다.");
  }

  if (operation.type === "event-upsert") {
    return validateUserTimelineEvent(operation.event);
  }

  if (operation.type === "event-delete" && isNonEmptyString(operation.eventId, COLLABORATION_EVENT_LIMITS.maxIdLength)) {
    return valid();
  }

  return invalid("협업 작업 형식이 올바르지 않습니다.");
}

export function sanitizeEventOperation(operation) {
  const validation = validateEventOperation(operation);
  if (!validation.ok) {
    return validation;
  }

  if (operation.type === "event-upsert") {
    return {
      ok: true,
      value: {
        type: "event-upsert",
        opId: operation.opId,
        clientId: operation.clientId,
        updatedAt: operation.updatedAt,
        event: sanitizeUserTimelineEvent(operation.event).value
      }
    };
  }

  return {
    ok: true,
    value: {
      type: "event-delete",
      opId: operation.opId,
      clientId: operation.clientId,
      updatedAt: operation.updatedAt,
      eventId: operation.eventId
    }
  };
}

export function operationWins(incoming, current) {
  if (!current) {
    return true;
  }
  if (incoming.updatedAt !== current.updatedAt) {
    return incoming.updatedAt > current.updatedAt;
  }
  return incoming.clientId > current.clientId;
}

export function isValidImageSource(value) {
  const imageSource = value.trim();
  if (!imageSource) {
    return true;
  }

  if (RASTER_DATA_URL_PATTERN.test(imageSource)) {
    return encodedDataUrlBytes(imageSource) <= COLLABORATION_EVENT_LIMITS.maxEncodedImageBytes;
  }

  try {
    const url = new URL(imageSource);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function encodedDataUrlBytes(dataUrl) {
  const base64 = dataUrl.split(",", 2)[1] ?? "";
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function isRecord(value) {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value, limit) {
  return isStringWithinLimit(value, limit) && value.trim().length > 0;
}

function isStringWithinLimit(value, limit) {
  return typeof value === "string" && value.length <= limit;
}

function valid() {
  return { ok: true };
}

function invalid(message) {
  return { ok: false, message };
}
