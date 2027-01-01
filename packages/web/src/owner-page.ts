// The owner's truck page: the sign-up form, or the truck's name and status.
import { html } from "hono/html";
import { form, page } from "./auth/pages.ts";
import type { SignUp, Truck } from "./truck.ts";

const STATUS = {
  waiting: "Waiting for approval. Until then, customers can't see your truck.",
  approved: "Approved. Customers can see your truck's stops.",
  refused: "Not approved. Customers can't see your truck.",
};
const TITLE = "My truck";

export const messages = (wrong: string[]) =>
  wrong.map((message) => html`<p><strong>${message}</strong></p>`);

export const truckPage = (truck: Truck, wrong: string[] = []) =>
  page(
    html`${messages(wrong)}
      <h3>${truck.name}</h3>
      <p>${STATUS[truck.status]}</p>
      ${truck.status === "refused" ? "" : html`<p><a href="/schedule">My schedule</a></p>`}`,
    TITLE,
  );

// No colon after a label: on the truck and schedule pages "Name: " and the like start the messages.
export const input = (name: string, label: string, type: string, value: string, required = true) =>
  html`<p><label for="${name}">${label}</label></p>
    <p>
      <input
        id="${name}"
        name="${name}"
        type="${type}"
        value="${value}"
        ${required ? "required" : ""}
      />
    </p>`;

export function signUpPage(typed: SignUp = { name: "", food: "", link: "" }, wrong: string[] = []) {
  const fields = html`${messages(wrong)} ${input("name", "Truck name", "text", typed.name)}
    ${input("food", "Food", "text", typed.food)}
    ${input("link", "Website or social link (https://…)", "url", typed.link)}
    <button>Send for approval</button>`;
  return page(form("/my-truck", fields), TITLE);
}
