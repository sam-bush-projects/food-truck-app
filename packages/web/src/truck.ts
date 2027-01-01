// A truck's sign-up and approval. Only this file (and the sample data) writes a truck's status.
import type { DatabaseSync } from "node:sqlite";
import { addTruck } from "./db.ts";

export type Truck = {
  id: number;
  name: string;
  food: string;
  link: string;
  status: "waiting" | "approved" | "refused";
};
export type SignUp = Pick<Truck, "name" | "food" | "link">;

export const tidy = (value: string) => value.replace(/\s+/g, " ").trim();
export const words = (value: string, max: number) =>
  [...value].length <= max && /[\p{L}\p{N}]/u.test(value);

/** The link in its standard spelling, or `undefined`. A name before `@` can pose as another site. */
function webLink(value: string): string | undefined {
  if (!URL.canParse(value)) return undefined;
  const { protocol, username, password, href } = new URL(value);
  const plain = /^https?:$/.test(protocol) && !username && !password;
  return plain && href.length <= 300 ? href : undefined;
}

const COLUMNS = "SELECT id, name, food, link, status FROM trucks";

export function accountTruck(db: DatabaseSync, accountId: number): Truck | undefined {
  return db.prepare(`${COLUMNS} WHERE account_id = ?`).get(accountId) as Truck | undefined;
}

/** Saves the truck as waiting and returns nothing wrong, or saves nothing and says what is. */
export function signUpTruck(db: DatabaseSync, accountId: number, typed: SignUp): string[] {
  if (accountTruck(db, accountId)) return ["You already have a truck."];
  const name = tidy(typed.name);
  const food = tidy(typed.food);
  const link = webLink(tidy(typed.link));
  const wrong: string[] = [];
  if (!words(name, 60)) wrong.push("Name: use up to 60 characters, with a letter or a number.");
  if (!words(food, 100)) wrong.push("Food: use up to 100 characters, with a letter or a number.");
  if (!link) {
    wrong.push(
      "Link: use a web address that starts with http:// or https://, up to 300 characters.",
    );
  }
  if (link && !wrong.length) addTruck(db, { accountId, name, food, link, status: "waiting" });
  return wrong;
}

/** Oldest first. */
export function waitingTrucks(db: DatabaseSync): Truck[] {
  return db.prepare(`${COLUMNS} WHERE status = 'waiting' ORDER BY id`).all() as Truck[];
}

/** Whether a truck was waiting under this id. A decision is final. */
export function decideTruck(db: DatabaseSync, id: number, status: "approved" | "refused"): boolean {
  const sql = "UPDATE trucks SET status = ? WHERE id = ? AND status = 'waiting'";
  return db.prepare(sql).run(status, id).changes === 1;
}
