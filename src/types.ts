export type EventSource = "default" | "user";

export type ViewMode = "horizontal" | "vertical";

export type GroupColor = "blue" | "green" | "amber" | "rose" | "violet" | "slate";

export type TimelineEvent = {
  id: string;
  year: number;
  title: string;
  description: string;
  imageUrl?: string;
  groupName?: string;
  groupColor?: GroupColor;
  category?: string;
  source: EventSource;
};

export type UserTimelineEvent = TimelineEvent & {
  source: "user";
};

export type EventInput = {
  year: string;
  title: string;
  description: string;
  imageUrl: string;
  groupName?: string;
  groupColor?: string;
  category?: string;
};

export type ImportPayload = {
  app?: string;
  version?: number;
  exportedAt?: string;
  events?: unknown;
};

export type ExportPayload = {
  app: "interactive-history-timeline";
  version: 2;
  exportedAt: string;
  events: UserTimelineEvent[];
};

export type Result<T> =
  | {
      ok: true;
      value: T;
    }
  | {
      ok: false;
      message: string;
    };
