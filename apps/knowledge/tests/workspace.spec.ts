import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { services } from "./service.ts";
test("Write Markdown, add an attribute, select a review, publish a version and withdraw it", async ({
  page,
  context,
}, info) => {
  const s = await services();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const mobile = info.project.name === "mobile";
  async function nav() {
    if (mobile) await page.getByRole("button", { name: "打开导航" }).click();
  }
  try {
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
    await expect(page.getByRole("checkbox", { name: "局部引用" })).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("checkbox", { name: "稍后处理" }),
    ).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "关闭", exact: true })
      .click();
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
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "撤回发布" }).click();
    await expect(page.getByRole("link", { name: "打开公开页面" })).toHaveCount(
      0,
    );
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
  } finally {
    await s.stop();
  }
});
test("Organize a clone, publish an explicit topic and download its selected attachment", async ({
  page,
  context,
}, info) => {
  const s = await services();
  try {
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
      buffer: await readFile(
        new URL("./fixtures/reading.pdf", import.meta.url),
      ),
    });
    await expect(page.locator(".cm-content")).toContainText("reading.pdf");
    await page.getByRole("button", { name: "保存笔记" }).click();
    await page.goto(s.origin + "/n/" + a);
    await page.getByRole("button", { name: "发布", exact: true }).click();
    await page.getByLabel("发布范围").selectOption("new");
    await page.getByLabel("专题名称").fill("阅读精选");
    await page.getByLabel("加入专题").selectOption(n);
    await page
      .getByRole("checkbox", { name: "公开附件 · reading.pdf" })
      .check();
    await page.getByRole("button", { name: "预览发布" }).click();
    await page.getByRole("button", { name: "确认发布" }).click();
    const link = page.getByRole("link", { name: "打开公开页面" });
    await expect(link).toBeVisible();
    const reader = await context.newPage();
    await reader.goto((await link.getAttribute("href"))!);
    await expect(
      reader.getByRole("heading", { name: "阅读精选" }),
    ).toBeVisible();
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
    await expect(reader.getByLabel("已渲染第 1 页")).toBeVisible();
    await reader.getByText("本页文本").click();
    await expect(reader.getByText("Reading", { exact: true })).toBeVisible();
    await reader.goto(s.reader);
    await reader.getByLabel("搜索公开知识").fill("正式文字");
    await expect(reader.getByRole("link", { name: "知识条目" })).toBeVisible();
    await expect(reader.getByRole("link", { name: "收藏夹" })).toHaveCount(0);
  } finally {
    await s.stop();
  }
});

test("Settings open as a page, edit Agent documents and return to the library", async ({
  page,
}, info) => {
  const s = await services();
  try {
    await page.goto(s.origin);
    if (info.project.name === "mobile")
      await page.getByRole("button", { name: "打开导航" }).tap();
    await page.getByRole("button", { name: "设置", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "知识库设置" }),
    ).toBeVisible();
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
  } finally {
    await s.stop();
  }
});
