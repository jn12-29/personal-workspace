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
    await s.stop();
  }
});
