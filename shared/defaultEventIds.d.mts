export const DEFAULT_EVENT_ID: {
  readonly JOSEON_FOUNDED: "joseon-founded";
  readonly FIRST_PRINCES_STRIFE: "first-princes-strife";
  readonly SECOND_PRINCES_STRIFE: "second-princes-strife";
  readonly SEJONG_ENTHRONED: "sejong-enthroned";
  readonly HUNMINJEONGEUM_CREATED: "hunminjeongeum-created";
  readonly HUNMINJEONGEUM_PUBLISHED: "hunminjeongeum-published";
  readonly IMJIN_WAR: "imjin-war";
  readonly INJO_RESTORATION: "injo-restoration";
  readonly JEONGMYO_WAR: "jeongmyo-war";
  readonly BYEONGJA_WAR: "byeongja-war";
};

export const DEFAULT_EVENT_IDS: readonly [
  "joseon-founded",
  "first-princes-strife",
  "second-princes-strife",
  "sejong-enthroned",
  "hunminjeongeum-created",
  "hunminjeongeum-published",
  "imjin-war",
  "injo-restoration",
  "jeongmyo-war",
  "byeongja-war"
];

export type DefaultEventId = (typeof DEFAULT_EVENT_IDS)[number];
export function isDefaultEventId(value: unknown): value is DefaultEventId;
