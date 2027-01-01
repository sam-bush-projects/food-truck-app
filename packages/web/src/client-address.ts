// Which address a request's limits count by.
import type { ClientAddress } from "./rate-limit.ts";

/**
 * The socket's address, or, with a header name, the address a trusted proxy puts in that header.
 * A missing or invalid value never falls back to the socket: `clientKey()` gives all such one count.
 */
export function clientAddressFrom(
  header: string | undefined,
  socketAddress: ClientAddress,
): ClientAddress {
  return header ? (c) => c.req.header(header) : socketAddress;
}
