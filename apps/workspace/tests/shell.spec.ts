import { test, expect } from "@playwright/test";
import { services } from "./services.ts";
test("Navigate, edit, link and restore work across apps", async ({
  page,
}, info) => {
  const s = await services();
  const mobile = info.project.name === "mobile";
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  try {
    await page.goto(s.origin);
    const origins = await (
      await page.request.get(s.origin + "/origins")
    ).json();
    for (const url of [origins.planner, origins.knowledge]) {
      expect((await page.request.get(url + "/api/agent/describe")).ok()).toBe(
        true,
      );
    }
    await expect(page.locator(".task")).toContainText("研究计划");
    await page.screenshot({ path: info.outputPath("home.png") });
    await button("知识库").click();
    await page.locator(".slot .new-note").click();
    await page.getByLabel("笔记标题").fill("实验设计");
    await button("创建并编辑").click();
    await page.locator(".cm-content").fill("实验草稿");
    await button("规划").click();
    await page
      .locator(".ws-side")
      .getByText("研究计划", { exact: true })
      .click();
    await expect(page.locator(".selected h1").first()).toHaveText("研究计划");
    await page.locator(".ws-tabs").getByText("实验设计").click();
    await expect(page.locator(".cm-content")).toContainText("实验草稿");
    await button("保存笔记").click();
    await expect(page.locator(".markdown")).toContainText("实验草稿");
    await button("项目关联").click();
    await page.getByLabel("规划事项").selectOption(s.pid);
    await button("建立关联").click();
    await expect
      .poll(
        async () =>
          (await (await page.request.get(s.origin + "/api/bootstrap")).json())
            .settings.projectLinks?.length,
      )
      .toBe(1);
    if (mobile) await button("项目").tap();
    else await button("项目").click();
    await page.locator(".projects .node").getByText("实验设计").click();
    if (!mobile) {
      await button("左右分屏").click();
      await expect(page.locator(".pane:visible")).toHaveCount(2);
      await page
        .getByRole("separator", { name: "调整分屏宽度" })
        .press("ArrowLeft");
    } else await expect(button("左右分屏")).toHaveCount(0);
    if (!mobile) await page.locator(".ws-tabs").getByText("研究计划").click();
    await page.reload();
    await expect(page.locator(".markdown")).toContainText("实验草稿");
    await expect(page.locator(".pane:visible")).toHaveCount(mobile ? 1 : 2);
    await page.screenshot({ path: info.outputPath("notes.png") });
    await button("项目关联").click();
    await button("解除关联").click();
    await expect
      .poll(
        async () =>
          (await (await page.request.get(s.origin + "/api/bootstrap")).json())
            .settings.projectLinks.length,
      )
      .toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
    await s.stop();
  }
});

test("Workspace preferences and Knowledge settings share the current service addresses", async ({
  page,
}, info) => {
  const s = await services();
  try {
    await page.goto(s.origin);
    const press = async (name: string) => {
      const b = page.getByRole("button", { name, exact: true }).first();
      if (info.project.name === "mobile") await b.tap();
      else await b.click();
    };
    await press("工作区设置");
    const settings = page.locator(".preferences");
    await expect(
      settings.getByRole("heading", { name: "工作区设置" }),
    ).toBeVisible();
    await expect(settings.locator(".service-version")).toHaveText([
      /^v\d/,
      /^v\d/,
    ]);
    await page.screenshot({ path: info.outputPath("preferences.png") });
    await press("深色");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await press("Knowledge 设置");
    await expect(
      page.getByRole("heading", { name: "知识库设置" }),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("CLI 连接命令")).toHaveValue(
      "knowledge config --server " +
        (await (await page.request.get(s.origin + "/origins")).json())
          .knowledge,
    );
    await page.screenshot({ path: info.outputPath("knowledge-settings.png") });
    await page.getByRole("button", { name: /overview.md/ }).click();
    await expect(page.getByLabel("工作区文件内容")).not.toHaveValue("");
    await expect(page.getByLabel("工作区文件内容")).toHaveAttribute(
      "readonly",
      "",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await press("在工作区设置中调整");
    await press("跟随系统");
    await press("恢复初始布局");
    await press("确认恢复");
    await expect(page.locator(".task")).toContainText("研究计划");
  } finally {
    await page.context().close();
    await s.stop();
  }
});

test("Recover from a failed origin lookup without losing the requested tab", async ({
  page,
}, info) => {
  const s = await services();
  try {
    await page.route("**/origins", (route) => route.fulfill({ status: 503 }), {
      times: 1,
    });
    await page.goto(s.origin + "/#settings");
    const retry = page.getByRole("button", { name: "重试连接" });
    if (info.project.name === "mobile") await retry.tap();
    else await retry.press("Enter");
    await expect(
      page.getByRole("heading", { name: "工作区设置" }),
    ).toBeVisible();
  } finally {
    await page.context().close();
    await s.stop();
  }
});

test("Planner sidebar opens a linked record without losing its branch", async ({
  page,
}, info) => {
  const s = await services();
  try {
    await page.goto(s.origin);
    await page.getByRole("button", { name: "规划", exact: true }).click();
    const side = page.locator(".ws-side");
    const toggle = side.getByRole("button", {
      name: "研究计划 的关联记录 1 条",
    });
    if (info.project.name === "mobile") await toggle.tap();
    else await toggle.press("Enter");
    const linked = side.getByRole("button", { name: /文献讨论要点/ });
    await expect(linked).toBeVisible();
    await page.screenshot({ path: info.outputPath("sidebar-records.png") });
    await linked.click();
    await expect(
      page.getByRole("complementary", { name: "记录详情" }),
    ).toContainText("文献讨论要点");
    await expect(page).toHaveURL(new RegExp("focus=" + s.pid));
  } finally {
    await page.context().close();
    await s.stop();
  }
});
