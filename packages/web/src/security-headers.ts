// The browser may load scripts, map data, fonts and images from this site only.
import { secureHeaders } from "hono/secure-headers";

const SELF = ["'self'"];

export function securityHeaders(publicUrl: string) {
  return secureHeaders({
    // A year, for this host alone: the rest of the domain isn't this site's to decide.
    strictTransportSecurity: new URL(publicUrl).protocol === "https:" ? "max-age=31536000" : false,
    // With the default, `no-referrer`, browsers send `Origin: null` on our own forms.
    referrerPolicy: "same-origin",
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      scriptSrc: SELF,
      connectSrc: SELF,
      workerSrc: SELF,
      fontSrc: SELF,
      imgSrc: ["'self'", "data:", "blob:"], // the map library's button icons
      styleSrc: ["'self'", "'unsafe-inline'"],
      baseUri: SELF,
      formAction: SELF,
      frameAncestors: ["'none'"],
    },
  });
}
