export type EventSource = "default" | "user";

export type ViewMode = "horizontal" | "vertical";

export type TimelineEvent = {
  id: string;
  year: number;
  title: string;
  description: string;
  imageUrl?: string;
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
};

export type ImportPayload = {
  app?: string;
  exportedAt?: string;
  events?: unknown;
};

export type ExportPayload = {
  app: "interactive-history-timeline";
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
