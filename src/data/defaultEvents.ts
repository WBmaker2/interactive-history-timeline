import type { TimelineEvent } from "../types";
import { DEFAULT_EVENT_ID } from "../../shared/defaultEventIds.mjs";

export const defaultEvents: TimelineEvent[] = [
  {
    id: DEFAULT_EVENT_ID.JOSEON_FOUNDED,
    year: 1392,
    title: "조선 건국",
    description: "이성계가 새 왕조 조선을 세우며 새로운 정치 질서가 시작되었습니다.",
    category: "건국",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.FIRST_PRINCES_STRIFE,
    year: 1398,
    title: "제1차 왕자의 난",
    description: "왕위 계승을 둘러싼 갈등으로 조선 초기 권력 구조가 크게 흔들렸습니다.",
    category: "정치",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.SECOND_PRINCES_STRIFE,
    year: 1400,
    title: "제2차 왕자의 난",
    description: "왕자들 사이의 또 다른 권력 다툼 끝에 태종이 왕위에 오르는 흐름이 만들어졌습니다.",
    category: "정치",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.SEJONG_ENTHRONED,
    year: 1418,
    title: "세종 즉위",
    description: "세종이 왕위에 올라 과학, 문화, 제도 정비가 활발히 이루어졌습니다.",
    category: "문화",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.HUNMINJEONGEUM_CREATED,
    year: 1443,
    title: "훈민정음 창제",
    description: "백성이 쉽게 익혀 쓸 수 있는 새로운 문자 훈민정음이 만들어졌습니다.",
    category: "문화",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.HUNMINJEONGEUM_PUBLISHED,
    year: 1446,
    title: "훈민정음 반포",
    description: "훈민정음이 세상에 널리 알려지며 우리 문자 생활에 큰 변화가 생겼습니다.",
    category: "문화",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.IMJIN_WAR,
    year: 1592,
    title: "임진왜란",
    description: "일본의 침략으로 시작된 전쟁으로 조선 사회와 동아시아 정세가 크게 흔들렸습니다.",
    category: "전쟁",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.INJO_RESTORATION,
    year: 1623,
    title: "인조반정",
    description: "광해군을 몰아내고 인조가 왕위에 오른 정치적 사건입니다.",
    category: "정치",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.JEONGMYO_WAR,
    year: 1627,
    title: "정묘호란",
    description: "후금이 조선을 침략하면서 조선의 외교와 국방 문제가 드러났습니다.",
    category: "전쟁",
    source: "default"
  },
  {
    id: DEFAULT_EVENT_ID.BYEONGJA_WAR,
    year: 1636,
    title: "병자호란",
    description: "청의 침략으로 인조가 남한산성에서 항전했고, 조선 후기 국제 질서 변화와 연결됩니다.",
    category: "전쟁",
    source: "default"
  }
];
