// The browser may load scripts, map data, fonts and images from this site only.
// No Strict-Transport-Security here: that belongs to the `deploy` spec.
import { secureHeaders } from "hono/secure-headers";

const SELF = ["'self'"];

export const securityHeaders = secureHeaders({
  strictTransportSecurity: false,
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
