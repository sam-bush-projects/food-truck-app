// The pages behind "Truck not here?": plain forms, no account and no script.
import { html } from "hono/html";
import { form, page } from "./auth/pages.ts";
import type { PublicStop } from "./public-stops.ts";

const frame = (content: unknown) =>
  page(
    html`${content}
      <p><a href="/">Back to the map</a></p>`,
    "Truck not here?",
  );

export const askPage = ({ id, truck, place }: PublicStop) =>
  frame(
    html`<p>Is ${truck} not at ${place}?</p>
      ${form(`/stops/${id}/not-here`, html`<button>It's not here</button>`)}`,
  );

// The same whether or not the report counted.
export const thanksPage = () => frame(html`<p>Thank you for telling us.</p>`);

export const noReportPage = () => frame(html`<p>This stop can't be reported right now.</p>`);
