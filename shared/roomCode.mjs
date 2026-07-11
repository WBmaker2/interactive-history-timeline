export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_PATTERN_SOURCE = `[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}`;

const ROOM_CODE_CHARACTERS = new Set(ROOM_CODE_ALPHABET);

export function normalizeRoomCode(value) {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

export function sanitizeRoomCodeInput(value) {
  return normalizeRoomCode(value)
    .split("")
    .filter((character) => ROOM_CODE_CHARACTERS.has(character))
    .slice(0, ROOM_CODE_LENGTH)
    .join("");
}

export function isRoomCode(value) {
  const code = normalizeRoomCode(value);
  return code.length === ROOM_CODE_LENGTH && [...code].every((character) => ROOM_CODE_CHARACTERS.has(character));
}

export function generateRoomCode(random = Math.random) {
  let code = "";
  for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
    code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}
