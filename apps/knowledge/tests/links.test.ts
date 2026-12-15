import assert from "node:assert/strict";
import test from "node:test";
import fc from "fast-check";
import { publicMarkdown } from "../server/links.ts";

test("Published Markdown exposes only selected notes and assets, including reference links", () => {
  const link = fc.record({
    id: fc.uuid(),
    kind: fc.constantFrom("n", "a"),
    publish: fc.boolean(),
    reference: fc.boolean(),
  });
  fc.assert(
    fc.property(
      fc.uniqueArray(link, {
        selector: (x) => x.id,
        minLength: 1,
        maxLength: 12,
      }),
      (links) => {
        const notes = new Set<string>();
        const assets = new Set<string>();
        const markdown = links
          .map(({ id, kind, publish, reference }, i) => {
            if (publish) (kind === "n" ? notes : assets).add(id);
            const label = (kind === "a" ? "!" : "") + "[标题-" + i + "-]";
            const url = "/" + kind + "/" + id;
            return reference
              ? label + "[ref" + i + "]\n\n[ref" + i + "]: " + url
              : label + "(" + url + ")";
          })
          .join("\n\n");
        const { body } = publicMarkdown(markdown, notes, assets);
        links.forEach(({ id, publish }, i) => {
          assert.equal(body.includes(id), publish);
          assert.equal(body.includes("标题-" + i + "-"), publish);
        });
      },
    ),
  );
});
