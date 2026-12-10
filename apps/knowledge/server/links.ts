import { unified } from "unified";
import parse from "remark-parse";
import stringify from "remark-stringify";
import gfm from "remark-gfm";
import math from "remark-math";
import { visit } from "unist-util-visit";
import type { RootContent } from "mdast";

const parser = unified().use(parse).use(gfm).use(math).use(stringify);
const internal = /^\/(n|a)\/([0-9a-f-]{36})$/i;
function localReference(url: string) {
  const parsed = URL.parse(url, "https://knowledge.invalid");
  return parsed && internal.exec(parsed.pathname);
}
export function references(markdown: string) {
  const notes = new Set<string>(),
    assets = new Set<string>();
  visit(parser.parse(markdown), (node) => {
    if ("url" in node) {
      const match = localReference(node.url);
      if (match) (match[1] === "n" ? notes : assets).add(match[2]);
    }
  });
  return { notes: [...notes], assets: [...assets] };
}
export function publicMarkdown(
  markdown: string,
  notes: Set<string>,
  assets: Set<string>,
) {
  const tree = parser.parse(markdown);
  const warnings = new Set<string>();
  const blockedDefinitions = new Set<string>();
  function allowed(url: string, image: boolean) {
    const match = localReference(url);
    if (match) return (match[1] === "n" ? notes : assets).has(match[2]);
    return !image && /^(https?:\/\/|mailto:|#)/i.test(url);
  }
  visit(tree, (node) => {
    if ("url" in node) {
      const link = localReference(node.url);
      if (link) node.url = "/" + link[1] + "/" + link[2];
    }
  });
  const imageDefinitions = new Set<string>();
  visit(tree, "imageReference", (node) => {
    imageDefinitions.add(node.identifier);
  });
  visit(tree, "definition", (node) => {
    if (!allowed(node.url, imageDefinitions.has(node.identifier)))
      blockedDefinitions.add(node.identifier);
  });
  visit(tree, (node, index, parent) => {
    if (index === undefined || !parent) return;
    if (
      node.type === "html" ||
      (node.type === "definition" && blockedDefinitions.has(node.identifier)) ||
      ("url" in node && !allowed(node.url, node.type === "image")) ||
      ((node.type === "linkReference" || node.type === "imageReference") &&
        blockedDefinitions.has(node.identifier))
    ) {
      warnings.add("url" in node ? node.url : node.type);
      parent.children[index] = {
        type: "text",
        value: node.type === "definition" ? "" : "〔未公开内容〕",
      } as RootContent;
      return "skip";
    }
  });
  return { body: parser.stringify(tree), warnings: [...warnings] };
}
