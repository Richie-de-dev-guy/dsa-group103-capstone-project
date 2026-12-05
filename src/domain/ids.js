import { randomUUID, randomInt } from "node:crypto";

export function newId() {
  return randomUUID();
}

export function newReference() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let reference = "";
  for (let index = 0; index < 8; index += 1) {
    reference += alphabet[randomInt(alphabet.length)];
  }
  return reference;
}
