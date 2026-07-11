export type PolicyValidationResult = { ok: true } | { ok: false; message: string };
export type PolicySanitizationResult<T> = { ok: true; value: T } | { ok: false; message: string };

export const COLLABORATION_EVENT_LIMITS: {
  readonly minYear: number;
  readonly maxYear: number;
  readonly maxEvents: number;
  readonly maxIdLength: number;
  readonly maxOperationIdLength: number;
  readonly maxClientIdLength: number;
  readonly title: number;
  readonly description: number;
  readonly groupName: number;
  readonly category: number;
  readonly imageSource: number;
  readonly maxEncodedImageBytes: number;
};

export function validateEventList(events: unknown): PolicyValidationResult;
export function validateUserTimelineEvent(event: unknown): PolicyValidationResult;
export function validateEventOperation(operation: unknown): PolicyValidationResult;
export function sanitizeEventList(events: unknown): PolicySanitizationResult<Array<Record<string, unknown>>>;
export function sanitizeUserTimelineEvent(event: unknown): PolicySanitizationResult<Record<string, unknown>>;
export function sanitizeEventOperation(operation: unknown): PolicySanitizationResult<Record<string, unknown>>;
export function operationWins(
  incoming: { updatedAt: number; clientId: string },
  current?: { updatedAt: number; clientId: string }
): boolean;
export function isValidImageSource(value: string): boolean;
