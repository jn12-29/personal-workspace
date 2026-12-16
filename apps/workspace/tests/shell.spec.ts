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
    await expect(page.locator(".markdown:not(.linked-body)")).toContainText(
      "实验草稿",
    );
    await button("项目关联").click();
    await page.getByRole("combobox", { name: "规划事项" }).selectOption(s.pid);
    await button("建立关联").click();
    await expect
      .poll(
        async () =>
          (await (await page.request.get(s.origin + "/api/bootstrap")).json())
            .settings.projectLinks?.length,
      )
      .toBe(1);
    const link = (
      await (await page.request.get(s.origin + "/api/bootstrap")).json()
    ).settings.projectLinks[0];
    const reverse = await page.request.get(
      s.origin + "/api/projects/by-note/" + link.note,
    );
    expect(await reverse.json()).toEqual([
      { project: s.pid, parent: null, title: "研究计划" },
    ]);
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
    await expect(page.locator(".markdown:not(.linked-body)")).toContainText(
      "实验草稿",
    );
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

test("Workspace preferences and Knowledge settings share one connection", async ({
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
    await expect(settings.locator(".service-version")).toHaveText(
      /^v[\d.]+ · 生产环境$/,
    );
    await page.screenshot({
      path: info.outputPath("preferences.png"),
      scale: "css",
      animations: "disabled",
    });
    await press("深色");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const showRecords = settings.getByRole("switch", { name: "显示记录" });
    if (info.project.name === "mobile") await showRecords.tap();
    else await showRecords.press("Space");
    await expect(showRecords).not.toBeChecked();
    await settings.locator(".record-visibility").screenshot({
      path: info.outputPath("preferences-dark.png"),
      scale: "css",
      animations: "disabled",
    });
    await press("知识库设置");
    await expect(
      page.getByRole("heading", { name: "知识库设置" }),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("CLI 连接命令")).toHaveValue(
      "workspace config --server " + s.origin,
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
    await press("在工作区设置中调整");
    await expect(showRecords).not.toBeChecked();
    await press("跟随系统");
    await press("恢复初始布局");
    await press("确认恢复");
    await expect(page.locator(".task")).toContainText("研究计划");
  } finally {
    await page.context().close();
    await s.stop();
  }
});

test("Recover from a failed service lookup without losing the requested tab", async ({
  page,
}, info) => {
  const s = await services();
  try {
    await page.route(
      "**/api/service",
      (route) => route.fulfill({ status: 503 }),
      {
        times: 1,
      },
    );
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
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await side.getByRole("button", { name: "显示封存" }).click();
    await side.getByRole("button", { name: "折叠记录" }).click();
    await expect(side.getByText("阅读论文", { exact: true })).toBeVisible();
    await expect(
      side.getByRole("button", { name: /文献讨论要点/ }),
    ).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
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
    await page.getByRole("button", { name: "关闭记录" }).click();
    const tree = page.getByRole("region", { name: "当前分支" });
    await expect(
      tree.getByRole("button", { name: "显示封存" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(tree.getByRole("button", { name: "折叠记录" })).toBeVisible();
  } finally {
    await page.context().close();
    await s.stop();
  }
});

test("Cancel a resize or clear a search without losing the current view", async ({
  page,
}, info) => {
  const s = await services();
  try {
    const mobile = info.project.name === "mobile";
    await page.emulateMedia({
      colorScheme: "dark",
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    await page.goto(s.origin);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 680 });
      await button("知识库").tap();
      const input = page.getByLabel("搜索知识库");
      await input.fill("阅读");
      await input.press("Escape");
      await expect(input).toHaveValue("");
      await input.press("Escape");
      await expect(button("切换侧栏")).toBeFocused();
      await expect(page.locator(".ws-side")).toBeHidden();
    } else {
      await button("知识库").click();
      await page.locator(".slot .new-note").click();
      await page.getByLabel("笔记标题").fill("长文");
      await button("创建并编辑").click();
      const editor = page.locator(".cm-content");
      await editor.fill(
        "长文编辑测试，保留草稿与光标位置。"
          .repeat(5)
          .concat("\n")
          .repeat(1200),
      );
      await button("左右分屏").click();
      const bar = page.getByRole("separator", { name: "调整分屏宽度" });
      const box = (await bar.boundingBox())!;
      await page.mouse.move(box.x + 2, box.y + 60);
      await page.mouse.down();
      await page.evaluate(() => {
        const sample = { frames: [] as number[], tasks: 0 };
        const observer = new PerformanceObserver(
          (list) => (sample.tasks += list.getEntries().length),
        );
        observer.observe({ type: "longtask" });
        let last = 0;
        function frame(t: number) {
          if (last) sample.frames.push(t - last);
          last = t;
          if (document.querySelector("[data-resizing]"))
            requestAnimationFrame(frame);
          else observer.disconnect();
        }
        requestAnimationFrame(frame);
        Object.assign(window, { sample });
      });
      await page.mouse.move(box.x + 122, box.y + 60, { steps: 40 });
      await page.mouse.move(box.x - 72, box.y + 60, { steps: 60 });
      await expect(bar).not.toHaveAttribute("aria-valuenow", "50");
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect(bar).toHaveAttribute("aria-valuenow", "50");
      const sample = await page.evaluate(
        () =>
          (window as unknown as { sample: { frames: number[]; tasks: number } })
            .sample,
      );
      const frames = sample.frames.sort((a, b) => a - b);
      console.log(
        "SPLIT_RESIZE",
        JSON.stringify({
          frames: frames.length,
          p95: frames[Math.floor(frames.length * 0.95)],
          max: frames.at(-1),
          longTasks: sample.tasks,
        }),
      );
      await bar.press("Shift+ArrowRight");
      await expect(bar).toHaveAttribute("aria-valuenow", "60");
      await bar.dblclick();
      await expect(bar).toHaveAttribute("aria-valuenow", "50");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 840, height: 800 });
      await expect(page.locator(".ws-side")).toBeHidden();
      await expect(page.locator(".pane:visible")).toHaveCount(2);
    }
    await page.screenshot({ path: info.outputPath("compact.png") });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  } finally {
    await page.context().close();
    await s.stop();
  }
});

test("Reorder tabs without navigating or closing them", async ({
  page,
}, info) => {
  const s = await services();
  try {
    await page.goto(s.origin);
    await page.getByRole("button", { name: "工作区设置", exact: true }).click();
    const labels = page.locator(".ws-tab span");
    await expect(labels).toHaveText(["首页", "工作区设置"]);
    const first = page.locator(".ws-tab").first().locator("button").first();
    if (info.project.name === "mobile") await first.press("Alt+ArrowRight");
    else {
      const target = page.locator(".ws-tab").last();
      const box = (await target.boundingBox())!;
      await first.dragTo(target, {
        targetPosition: { x: box.width - 8, y: 12 },
      });
    }
    await expect(labels).toHaveText(["工作区设置", "首页"]);
    await expect(page).toHaveURL(/#settings/);
    await page.reload();
    await expect(labels).toHaveText(["工作区设置", "首页"]);
  } finally {
    await page.context().close();
    await s.stop();
  }
});

test("Workspace search opens the selected record from a shared database", async ({
  page,
}) => {
  const s = await services();
  try {
    await page.goto(s.origin);
    const input = page.getByRole("searchbox", { name: "搜索工作区" });
    await page.route(
      "**/api/search/workspace?*",
      (route) => route.fulfill({ status: 503 }),
      { times: 1 },
    );
    await input.fill("研究计划");
    await page.getByRole("alert").getByRole("button", { name: "重试" }).click();
    await expect(input).toHaveValue("研究计划");
    await expect(
      page.getByRole("button", { name: "事项 研究计划", exact: true }),
    ).toBeVisible();
    await input.fill("文献讨论");
    await input.press("Enter");
    await expect(page).toHaveURL(/record=/);
    await expect(page.locator(".pane:visible")).toContainText("文献讨论要点");
  } finally {
    await page.context().close();
    await s.stop();
  }
});

test("Development skips the active port and edits a private copy with Vite", async ({
  page,
}, info) => {
  const source = await services();
  try {
    const origin = await source.devCopy();
    expect(Number(new URL(origin).port)).toBeGreaterThan(
      Number(new URL(source.origin).port),
    );
    const api = async (base: string, path: string) =>
      (await page.request.get(base + path)).json();
    expect(await api(origin, "/api/service")).toMatchObject({
      origin,
      mode: "development",
      product: "Personal Workspace",
    });
    const copy = await api(origin, "/api/bootstrap");
    expect(copy.mode).toBe("development");
    expect(copy.epoch).not.toBe(
      (await api(source.origin, "/api/bootstrap")).epoch,
    );
    const ws = page.waitForEvent(
      "websocket",
      (socket) => new URL(socket.url()).host === new URL(origin).host,
    );
    await page.goto(origin);
    await expect(page.getByText("开发环境", { exact: true })).toBeVisible();
    await ws;
    await expect(page.locator(".task")).toContainText("研究计划");
    await page.getByRole("button", { name: "规划", exact: true }).click();
    await expect(page.locator(".ws-side")).toContainText("研究计划");
    const knowledge = page.getByRole("button", { name: "知识库", exact: true });
    if (info.project.name === "mobile") await knowledge.tap();
    else await knowledge.click();
    await page.locator(".slot .new-note").click();
    await page.getByLabel("笔记标题").fill("开发副本");
    await page.getByRole("button", { name: "创建并编辑" }).click();
    await expect(page.locator(".cm-content")).toBeVisible();
    const path = "/api/agent/knowledge/workspace?limit=1";
    expect((await api(origin, path)).revision).toBe(1);
    expect((await api(source.origin, path)).revision).toBe(0);
  } finally {
    await page.context().close();
    await source.stop();
  }
});

test("Keep the reminder, scroll position and draft when returning from details", async ({
  page,
}, info) => {
  const s = await services();
  const mobile = info.project.name === "mobile";
  try {
    await page.emulateMedia({ colorScheme: mobile ? "dark" : "light" });
    await page.setViewportSize({ width: mobile ? 320 : 900, height: 740 });
    await page.goto(s.origin + "/#planner?view=plan");
    if (!mobile) {
      const bar = page.getByRole("separator", { name: "调整侧栏宽度" });
      await bar.press("Home");
      const x = (await bar.boundingBox())!.x;
      await bar.press("ArrowRight");
      expect((await bar.boundingBox())!.x).toBeGreaterThan(x);
      await page.reload();
      await expect(bar).toHaveAttribute("aria-valuenow", "232");
    }
    const group = page.getByRole("button", { name: "随想提醒 1" });
    const reminder = page.getByRole("button", { name: /文献讨论要点 发生于/ });
    await expect(reminder).toBeVisible();
    await group.click();
    await expect(reminder).toBeHidden();
    await group.press("Enter");
    await expect(reminder).toBeVisible();
    const pane = page.locator(".pane.selected");
    expect(
      await pane.evaluate((n) => n.scrollWidth - n.clientWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: info.outputPath("reminders.png"),
      scale: "css",
      animations: "disabled",
    });
    if (mobile) await reminder.tap();
    else await reminder.press("Enter");
    const detail = page.getByRole("complementary", { name: "记录详情" });
    await detail.getByRole("button", { name: "编辑", exact: true }).click();
    const body = detail.getByRole("textbox", { name: "正文", exact: true });
    await body.fill("保留这段草稿");
    await body.press("Escape");
    const warning = page.getByRole("dialog", { name: "放弃修改" });
    await expect(warning.getByRole("button", { name: "取消" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(body).toHaveValue("保留这段草稿");
    await detail.getByRole("button", { name: "关闭记录" }).click();
    await warning.getByRole("button", { name: "放弃修改" }).click();
    await expect(reminder).toBeFocused();
  } finally {
    await page.context().close();
    await s.stop();
  }
});
