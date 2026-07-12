export const DEFAULT_EVENT_ID = Object.freeze({
  JOSEON_FOUNDED: "joseon-founded",
  FIRST_PRINCES_STRIFE: "first-princes-strife",
  SECOND_PRINCES_STRIFE: "second-princes-strife",
  SEJONG_ENTHRONED: "sejong-enthroned",
  HUNMINJEONGEUM_CREATED: "hunminjeongeum-created",
  HUNMINJEONGEUM_PUBLISHED: "hunminjeongeum-published",
  IMJIN_WAR: "imjin-war",
  INJO_RESTORATION: "injo-restoration",
  JEONGMYO_WAR: "jeongmyo-war",
  BYEONGJA_WAR: "byeongja-war"
});

export const DEFAULT_EVENT_IDS = Object.freeze([
  DEFAULT_EVENT_ID.JOSEON_FOUNDED,
  DEFAULT_EVENT_ID.FIRST_PRINCES_STRIFE,
  DEFAULT_EVENT_ID.SECOND_PRINCES_STRIFE,
  DEFAULT_EVENT_ID.SEJONG_ENTHRONED,
  DEFAULT_EVENT_ID.HUNMINJEONGEUM_CREATED,
  DEFAULT_EVENT_ID.HUNMINJEONGEUM_PUBLISHED,
  DEFAULT_EVENT_ID.IMJIN_WAR,
  DEFAULT_EVENT_ID.INJO_RESTORATION,
  DEFAULT_EVENT_ID.JEONGMYO_WAR,
  DEFAULT_EVENT_ID.BYEONGJA_WAR
]);

const DEFAULT_EVENT_ID_SET = new Set(DEFAULT_EVENT_IDS);

export function isDefaultEventId(value) {
  return typeof value === "string" && DEFAULT_EVENT_ID_SET.has(value);
}
