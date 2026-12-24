// GitHub Pages serves files, not routes. This gives every route a real index.html, so refreshing or
// sharing a deep link returns 200, and gives each occasion its own preview picture in chat apps.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const dist = "dist", html = readFileSync(`${dist}/index.html`, "utf8");
const site = (process.env.SITE_URL || "http://localhost:4173/everglow").replace(/\/+$/, "").replace(/^http:(?=\/\/[^/]*\.github\.io)/, "https:");
const EVENTS = {
  christmas: "Someone saved you a spot under their tree", valentine: "A love letter is missing here: yours", birthday: "Bring a present to the birthday room", newyear: "Put a wish in the jar",
  anniversary: "Leave a memory under the arch", friendship: "There’s a space on the wall for your note", graduation: "They made it. Leave a few words", farewell: "Pack something in the farewell trunk",
};
const base = html.match(/src="([^"]*)assets\//)[1], assets = readdirSync(`${dist}/assets`);
/** Pages that open with a scene start fetching its code and picture at once, instead of after the app has loaded. */
const early = (still) => assets.filter((f) => /^Stage-.*\.js$/.test(f)).map((f) => `<link rel="modulepreload" href="${base}assets/${f}" />`).join("") +
  (still ? `<link rel="preload" as="image" href="${base}scenes/wide/${still}.webp" fetchpriority="high" />` : "");
const page = (route, { still, title = "Everglow: gifts that wait for the day", text = "Wrap a message. Nobody can open it before the day.", image = "christmas", index = false } = {}) => {
  const og = [
    ["og:type", "website"], ["og:site_name", "Everglow"], ["og:title", title], ["og:description", text], ["og:url", `${site}/${route}`], ["og:image", `${site}/og/${image}.jpg`], ["og:image:width", "1200"], ["og:image:height", "630"],
  ].map(([k, v]) => `<meta property="${k}" content="${v}" />`).join("") + (still === undefined ? "" : early(still)) + `<meta name="twitter:card" content="summary_large_image" />` + (index ? "" : `<meta name="robots" content="noindex" />`);
  mkdirSync(path.join(dist, route), { recursive: true });
  writeFileSync(path.join(dist, route, "index.html"), html.replace("<!--og-->", og));
};
page("", { index: true, still: "christmas" });
page("create/", { still: null, title: "Make a space on Everglow", index: true }); page("privacy/", { index: true });
for (const r of ["my/", "my/edit/", "my/book/", "login/", "account/", "admin/", "forgot/", "reset/"]) page(r);
page("my/space/", { still: null }); page("k/", { title: "Your gift on Everglow" }); page("claim/", { title: "Someone made this for you", text: "Friends have been leaving you gifts. This link makes them yours to open." });
for (const [e, title] of Object.entries(EVENTS)) page(`t/${e}/`, { title, image: e, still: e });
writeFileSync(`${dist}/404.html`, html.replace("<!--og-->", '<meta name="robots" content="noindex" />'));
writeFileSync(`${dist}/.nojekyll`, "");
console.log("wrote route pages for", site);
