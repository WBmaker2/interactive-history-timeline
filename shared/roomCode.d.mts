export const ROOM_CODE_ALPHABET: string;
export const ROOM_CODE_LENGTH: 6;
export const ROOM_CODE_PATTERN_SOURCE: string;

export function normalizeRoomCode(value: unknown): string;
export function sanitizeRoomCodeInput(value: unknown): string;
export function isRoomCode(value: unknown): boolean;
export function generateRoomCode(random?: () => number): string;
