// The approver's list of waiting trucks.
import { html } from "hono/html";
import { form, page } from "./auth/pages.ts";
import type { Truck } from "./truck.ts";

const button = (id: number, verb: string, label: string) =>
  form(`/approvals/${id}/${verb}`, html`<button>${label}</button>`);

export function approvalPage(trucks: Truck[]) {
  const entries = trucks.map(
    ({ id, name, food, link }) =>
      html`<li>
        <h3>${name}</h3>
        <p class="soft">${food}</p>
        <p><a href="${link}">${link}</a></p>
        ${button(id, "approve", "Approve")} ${button(id, "refuse", "Refuse")}
      </li>`,
  );
  const list = entries.length
    ? html`<ul>
        ${entries}
      </ul>`
    : html`<p>No trucks are waiting.</p>`;
  return page(list, "Waiting trucks");
}
