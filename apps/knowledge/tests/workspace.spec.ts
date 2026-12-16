import { readFile } from "node:fs/promises";
import { test as base, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { services } from "./service.ts";

// Start before the browser context so Playwright closes Chromium connections
// before waiting for the HTTP servers to drain.
const test = base.extend<{ s: Awaited<ReturnType<typeof services>> }>({
  s: [
    async ({}, use) => {
      const service = await services();
      try {
        await use(service);
      } finally {
        await service.stop();
      }
    },
    { auto: true },
  ],
});

test("Write Markdown, add an attribute, select a review, publish a version and withdraw it", async ({
  s,
  page,
  context,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const mobile = info.project.name === "mobile";
  async function nav() {
    if (mobile) await page.getByRole("button", { name: "打开导航" }).click();
  }
  await page.goto(s.origin);
  await page
    .getByRole("main")
    .getByRole("button", { name: "新建笔记" })
    .click();
  await page.getByLabel("笔记标题").fill("知识组织实验");
  await page.getByRole("button", { name: "创建并编辑" }).click();
  await page
    .locator(".cm-content")
    .fill(
      "## 图结构\n\n用同一篇笔记记录关系。\n\n| 标签 | 说明 |\n| --- | --- |\n| SQLite | 中文检索 |\n\n$E=mc^2$\n\n```mermaid\ngraph LR\nA-->B\n```",
    );
  await page.getByRole("button", { name: "保存笔记" }).click();
  await expect(page.getByRole("heading", { name: "图结构" })).toBeVisible();
  await expect(page.locator(".katex")).toHaveCount(1);
  await expect(page.getByAltText("Mermaid 图表")).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").at(-1)!;
  await page.getByRole("button", { name: "属性关系与历史" }).click();
  await page.getByLabel("名称", { exact: true }).fill("主题");
  await page.getByLabel("属性值").fill("组织");
  await page.getByRole("button", { name: "添加属性" }).click();
  await expect(page.getByText("主题 · 组织")).toBeVisible();
  if (mobile) await page.getByRole("button", { name: "关闭面板" }).click();
  else await page.getByRole("button", { name: "属性关系与历史" }).click();
  const w = await (
    await page.request.get(s.origin + "/api/agent/workspace")
  ).json();
  const candidate = randomUUID();
  await page.request.post(s.origin + "/api/agent/apply", {
    headers: { Origin: s.origin },
    data: {
      epoch: w.epoch,
      baseRevision: w.revision,
      commandId: randomUUID(),
      payload: {
        op: "submit",
        batch: randomUUID(),
        actions: [
          { kind: "create", id: candidate, title: "局部引用", parent: id },
          { kind: "create", id: randomUUID(), title: "稍后处理" },
        ],
      },
    },
  });
  await nav();
  await page.getByRole("button", { name: "变更审阅" }).click();
  const card = page.locator(".review-card").filter({ hasText: "局部引用" });
  await card.getByRole("button", { name: "编辑建议" }).click();
  await card.getByLabel("建议正文").fill("来自审阅者的补充");
  await card.getByRole("button", { name: "保存建议" }).click();
  await expect(
    card.getByText("来自审阅者的补充", { exact: false }).first(),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "局部引用" }).check();
  await page.getByRole("button", { name: "接受所选" }).click();
  await expect(page.getByRole("checkbox", { name: "局部引用" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "稍后处理" })).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  await page.getByRole("button", { name: "更多笔记操作" }).click();
  await page.getByRole("button", { name: "发布", exact: true }).click();
  await page.getByRole("button", { name: "预览发布" }).click();
  await expect(page.getByRole("heading", { name: "读者预览" })).toBeVisible();
  await page.getByRole("button", { name: "确认发布" }).click();
  await expect(
    page.getByRole("link", { name: "打开公开页面" }),
  ).toHaveAttribute("href", s.reader + "/n/" + id);
  const reader = await context.newPage();
  await reader.goto(s.reader + "/n/" + id);
  await expect(
    reader.getByRole("heading", { name: "知识组织实验" }),
  ).toBeVisible();
  await expect(reader.getByRole("table")).toBeVisible();
  await expect(reader.getByAltText("Mermaid 图表")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "撤回发布" }).click();
  const confirmation = page.getByRole("dialog", { name: "确认撤回" });
  await expect(
    confirmation.getByRole("button", { name: "取消" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "打开公开页面" })).toBeVisible();
  await page.getByRole("button", { name: "撤回发布" }).click();
  await confirmation.getByRole("button", { name: "确认撤回" }).click();
  await expect(page.getByRole("link", { name: "打开公开页面" })).toHaveCount(0);
  expect((await reader.reload())?.status()).toBe(404);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.getByAltText("Mermaid 图表")).toBeVisible();
  await page.screenshot({ path: info.outputPath("knowledge.png") });
  expect(errors).toEqual([]);
});
test("Organize a clone, publish an explicit topic and download its selected attachment", async ({
  s,
  page,
  context,
}, info) => {
  const w = await (
    await page.request.get(s.origin + "/api/agent/workspace")
  ).json();
  const [a, b, n] = Array.from({ length: 3 }, () => randomUUID());
  await page.request.post(s.origin + "/api/agent/apply", {
    headers: { Origin: s.origin },
    data: {
      epoch: w.epoch,
      commandId: randomUUID(),
      baseRevision: w.revision,
      payload: {
        op: "apply",
        actions: [
          { kind: "create", id: a, title: "阅读目录" },
          { kind: "create", id: b, title: "收藏夹" },
          {
            kind: "create",
            id: n,
            title: "知识条目",
            parent: a,
            body: "正式文字",
          },
        ],
      },
    },
  });
  await page.goto(s.origin + "/n/" + n);
  await page.getByRole("button", { name: "属性关系与历史" }).click();
  await page.getByLabel("目标位置").selectOption(b);
  await page.getByRole("button", { name: "添加归属" }).click();
  await expect(
    page.getByText("/收藏夹/知识条目", { exact: true }),
  ).toBeVisible();
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "关闭面板" }).click();
  else await page.getByRole("button", { name: "属性关系与历史" }).click();
  await page.getByRole("button", { name: "编辑", exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "reading.pdf",
    mimeType: "application/pdf",
    buffer: await readFile(new URL("./fixtures/reading.pdf", import.meta.url)),
  });
  await expect(page.locator(".cm-content")).toContainText("reading.pdf");
  await page.getByRole("button", { name: "保存笔记" }).click();
  await page.goto(s.origin + "/n/" + a);
  await page.getByRole("button", { name: "更多笔记操作" }).click();
  await page.getByRole("button", { name: "发布", exact: true }).click();
  await page.getByLabel("发布范围").selectOption("new");
  await page.getByLabel("专题名称").fill("阅读精选");
  await page.getByLabel("加入专题").selectOption(n);
  await page.getByRole("checkbox", { name: "公开附件 · reading.pdf" }).check();
  await page.getByRole("button", { name: "预览发布" }).click();
  await page.getByRole("button", { name: "确认发布" }).click();
  const link = page.getByRole("link", { name: "打开公开页面" });
  await expect(link).toBeVisible();
  const reader = await context.newPage();
  await reader.goto((await link.getAttribute("href"))!);
  await expect(reader.getByRole("heading", { name: "阅读精选" })).toBeVisible();
  await reader.getByRole("link", { name: "知识条目" }).click();
  await expect(reader.getByRole("link", { name: "专题目录" })).toBeVisible();
  const asset = await reader
    .getByRole("link", { name: "reading.pdf" })
    .first()
    .getAttribute("href");
  const response = await reader.request.get(s.reader + asset);
  expect(response.headers()["content-type"]).toContain("application/pdf");
  expect(await response.text()).toContain("Reading");
  await reader.goto(s.reader + asset);
  await expect(reader.locator(".pdfViewer canvas").first()).toBeVisible();
  await expect(reader.getByText("Reading", { exact: true })).toBeVisible();
  await expect(reader.getByRole("button", { name: "下一页" })).toHaveCount(0);
  await reader.locator(".pdfViewer .page").nth(1).scrollIntoViewIfNeeded();
  await expect(reader.getByText("Flowing", { exact: true })).toBeVisible();
  await reader.goto(s.reader);
  await reader.getByLabel("搜索公开知识").fill("正式文字");
  await expect(reader.getByRole("link", { name: "知识条目" })).toBeVisible();
  await expect(reader.getByRole("link", { name: "收藏夹" })).toHaveCount(0);
});

test("Settings open as a page, edit Agent documents and return to the library", async ({
  s,
  page,
}, info) => {
  await page.goto(s.origin);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "打开导航" }).tap();
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await expect(page.getByRole("heading", { name: "知识库设置" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("CLI 连接命令")).toHaveValue(
    "knowledge config --server " + s.origin,
  );
  await page.screenshot({ path: info.outputPath("settings.png") });
  await page.getByRole("button", { name: "深色" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByLabel("CLI 连接命令")).toBeVisible();
  const memory = page.getByRole("button", { name: /MEMORY.md/ });
  await memory.click();
  const editor = page.getByLabel("工作区文件内容");
  await editor.fill("测试偏好");
  await page.getByRole("button", { name: "保存文件" }).click();
  await expect(page.getByText("已保存文件")).toBeVisible();
  await page.keyboard.press("Escape");
  await memory.click();
  await expect(editor).toHaveValue("测试偏好");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "返回知识库" }).click();
  await page
    .getByRole("main")
    .getByRole("button", { name: "新建笔记" })
    .click();
  await page.getByLabel("笔记标题").fill("深色编辑");
  await page.getByRole("button", { name: "创建并编辑" }).click();
  await page.locator(".cm-content").fill("## 研究日志");
  await expect(page.locator(".cm-editor")).toHaveCSS(
    "background-color",
    "rgb(30, 34, 32)",
  );
  await page.screenshot({ path: info.outputPath("dark-editor.png") });
});

test("A typing burst preserves the latest draft and saving blocks conflicting edits", async ({
  s,
  page,
}, info) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("knowledge-draft:")) performance.mark("draft-write");
      write.call(this, key, value);
    };
  });
  await page.goto(s.origin);
  await page
    .getByRole("main")
    .getByRole("button", { name: "新建笔记" })
    .click();
  await page.getByLabel("笔记标题").fill("慢网测试");
  await page.getByRole("button", { name: "创建并编辑" }).click();
  const body = page.locator(".cm-content");
  await body.fill(("paragraph text ".repeat(20) + "\n").repeat(200));
  await body.press("Control+End");
  const burst = "abcdefghijklmnopqrst";
  const start = Date.now();
  if (info.project.name === "mobile") {
    await page.keyboard.insertText(burst);
    await expect(body).toContainText(burst);
  } else await body.pressSequentially(burst);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const draft = await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find((k) =>
      k.startsWith("knowledge-draft:"),
    )!;
    return {
      writes: performance.getEntriesByName("draft-write").length,
      body: JSON.parse(sessionStorage.getItem(key)!).body as string,
    };
  });
  console.log(
    "DRAFT_BURST",
    info.project.name,
    Date.now() - start,
    draft.writes,
  );
  expect(draft.body).toContain(burst);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/agent/apply",
    async (route) => {
      await gate;
      await route.fulfill({ status: 503 });
    },
    { times: 1 },
  );
  try {
    await body.press("Control+s");
    await expect(page.getByRole("button", { name: "取消编辑" })).toBeDisabled();
    await expect(body).toHaveAttribute("contenteditable", "false");
  } finally {
    release();
  }
  await expect(page.getByRole("alert")).toContainText("HTTP 503");
  await expect(
    page.getByRole("button", { name: "撤销", exact: true }),
  ).toHaveCount(0);
  await expect(body).toHaveAttribute("contenteditable", "true");
  await expect(body).toContainText(burst);
  await page.getByRole("button", { name: "保存笔记" }).click();
  await expect(page.locator(".markdown")).toContainText(burst);
  expect(
    await page.evaluate(() =>
      Object.keys(sessionStorage).some((k) => k.startsWith("knowledge-draft:")),
    ),
  ).toBe(false);
});

test("Search waits for composition and ignores cleared results", async ({
  page,
  s,
}, info) => {
  const queries: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/api/agent/search")
      queries.push(url.searchParams.get("q")!);
  });
  await page.goto(s.origin);
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "打开导航" }).tap();
  const box = page.getByRole("textbox", { name: "搜索知识库" });
  await box.dispatchEvent("compositionstart");
  await box.fill("zhishi");
  await box.fill("知识");
  await box.dispatchEvent("compositionend");
  await expect(page.getByText("没有匹配的笔记")).toBeVisible();
  expect(queries).toEqual(["知识"]);
  await box.fill("   ");
  await expect(page.getByText("知识树", { exact: true })).toBeVisible();
});

test("Retry a failed refresh without submitting a second edit", async ({
  page,
  s,
}) => {
  await page.route(
    "**/api/agent/workspace",
    (r) => r.fulfill({ status: 503 }),
    { times: 1 },
  );
  await page.goto(s.origin);
  await page.getByRole("button", { name: "重试" }).click();
  await page
    .getByRole("main")
    .getByRole("button", { name: "新建笔记" })
    .click();
  const title = page.getByLabel("笔记标题");
  await expect(title).toBeFocused();
  await title.fill("刷新测试");
  await title.press("Enter");
  const editor = page.locator(".cm-content");
  await expect(editor).toBeFocused();
  await editor.fill("已提交的正文");
  await page.route(
    "**/api/agent/context?*",
    (r) => r.fulfill({ status: 503 }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "保存笔记" }).click();
  await expect(page.getByRole("alert")).toContainText("未能加载最新内容");
  await page.getByRole("button", { name: "重试" }).click();
  await expect(page.locator(".markdown")).toContainText("已提交的正文");
  await page.reload();
  await expect(page.locator(".markdown")).toContainText("已提交的正文");
});

test("Note actions copy Markdown and keep trash reversible", async ({
  s,
  page,
  context,
  isMobile,
}, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  if (isMobile)
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", { value: undefined }),
    );
  await page.goto(s.origin);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page
    .getByRole("main")
    .getByRole("button", { name: "新建笔记" })
    .click();
  await page.getByLabel("笔记标题").fill("会议纪要");
  await button("创建并编辑").click();
  const body = "## 明日计划\n\n- **检查**界面";
  await page.locator(".cm-content").fill(body);
  await button("保存笔记").click();
  const more = button("更多笔记操作");
  const copy = button("复制笔记");
  await expect(button("删除")).toBeHidden();
  if (isMobile) await more.tap();
  else await more.press("Enter");
  await expect(copy).toBeInViewport();
  await expect(copy).toBeFocused();
  await page.screenshot({
    path: info.outputPath("note-menu.png"),
    animations: "disabled",
    scale: "css",
  });
  if (!isMobile) {
    await page.keyboard.press("ArrowDown");
    await expect(button("发布")).toBeFocused();
  }
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await more.click();
  await copy.click();
  await expect(page.getByText("已复制笔记")).toBeVisible();
  await expect(copy).toBeHidden();
  if (!isMobile)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "# 会议纪要\n\n" + body,
    );
  await more.click();
  await button("删除").click();
  await expect(button("取消")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "会议纪要" })).toBeVisible();
  await more.click();
  await button("删除").click();
  await button("移入回收站").click();
  await button("恢复笔记").click();
  await expect(more).toBeVisible();
});
