// A keyed hash of the network address. The address itself is never stored.
import { createHmac, randomBytes } from "node:crypto";
import { clientKey } from "./rate-limit.ts";

/** For when no key is set: hashes then match only until the next start. */
export const randomKey = () => randomBytes(32).toString("base64url");

export function networkHash(key: string, address?: string): string {
  return createHmac("sha256", key).update(clientKey(address)).digest("base64url");
}
