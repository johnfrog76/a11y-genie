import { describe, expect, it } from "vitest";
import { wasRedirected } from "../../src/scan-record.js";

// Whether a page ended somewhere other than the address asked for (#265). The URL parser adds the root's slash, so
// `http://127.0.0.1:5173` is `http://127.0.0.1:5173/`: no redirect, and no line or paragraph saying one. No browser.

describe("wasRedirected", () => {
  it.each([
    ["the same address", "http://127.0.0.1:5173/", "http://127.0.0.1:5173/", 0, false],
    ["the root's slash, added by the parser", "http://127.0.0.1:5173", "http://127.0.0.1:5173/", 0, false],
    ["a host in capitals", "http://LOCALHOST:5173/", "http://localhost:5173/", 0, false],
    ["the scheme's own port", "https://example.com:443/a", "https://example.com/a", 0, false],
    ["another path", "http://127.0.0.1:5173/old", "http://127.0.0.1:5173/new", 0, true],
    [
      "a redirect followed back to the same address",
      "http://127.0.0.1:5173/",
      "http://127.0.0.1:5173/",
      1,
      true,
    ],
    ["another origin", "http://127.0.0.1:5173/", "https://example.com/", 2, true],
  ])("%s", (_, requestedUrl, url, redirects, expected) => {
    expect(wasRedirected({ requestedUrl, url, redirects })).toBe(expected);
  });

  it("reads a 1.0 record, with no requestedUrl, as not redirected", () => {
    expect(wasRedirected({ url: "http://127.0.0.1:5173/" })).toBe(false);
  });
});
