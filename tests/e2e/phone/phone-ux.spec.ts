import { expect, test } from "@playwright/test";
import { restoreMayaSession } from "../support/member-session";

test.describe("phone web and PWA experience", () => {
  test("library keeps papers above the fold with bottom navigation and collapsible filters", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await restoreMayaSession(page);
    await expect(page).toHaveURL("/");

    const firstCard = page
      .getByRole("link", { name: /Attention Is All You Need/ })
      .first();
    await expect(firstCard).toBeVisible();
    const cardBox = await firstCard.boundingBox();
    expect(cardBox).not.toBeNull();
    // Papers appear well above the fold instead of below a stacked sidebar.
    expect(cardBox!.y).toBeLessThan(360);

    const nav = page.getByRole("navigation", { name: "Libraries" });
    await expect(nav).toBeVisible();
    const navBox = await nav.boundingBox();
    expect(navBox).not.toBeNull();
    expect(navBox!.y + navBox!.height).toBeLessThanOrEqual(844);
    expect(navBox!.y).toBeGreaterThan(740);

    await expect(
      nav.getByRole("link", { name: "Papers", exact: true }),
    ).toHaveAttribute("aria-current", "page");

    await expect(page).toHaveScreenshot(["product", "library-phone.png"], {
      animations: "disabled",
      maxDiffPixelRatio: 0.06,
    });

    const filtersButton = page.getByRole("button", { name: "Show filters" });
    await filtersButton.click();
    const filterRegion = page.getByRole("region", { name: "Library filters" });
    await expect(
      filterRegion.getByRole("link", { name: "transformers", exact: true }),
    ).toBeVisible();
    await expect(filterRegion.getByText("Export citations")).toBeVisible();
    await page.getByRole("button", { name: "Hide filters" }).click();

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

    // Narrowest phone width still keeps zero horizontal overflow.
    await page.setViewportSize({ width: 320, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  test("paper workspace uses compact top bar, expandable PDF tools, and bottom Reading/Chat switcher", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await restoreMayaSession(page);
    await page.goto("/paper/machine-learning/attention-is-all-you-need");

    await expect(page.getByText("Page 1 of 3")).toBeVisible();
    const renderedPage = page.locator(".page canvas").first();
    await expect(renderedPage).toBeVisible();
    await page.waitForLoadState("networkidle");

    // Annotation tools stay tucked inside the expandable drawer initially.
    const toolsToggle = page.getByRole("button", { name: "Show reader tools" });
    await expect(toolsToggle).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Highlight", exact: true }),
    ).toBeHidden();

    // Reading/Chat tabs are anchored to the bottom of the 100dvh app shell.
    const tablist = page.getByRole("tablist", { name: "Paper workspace" });
    const tabBox = await tablist.boundingBox();
    expect(tabBox).not.toBeNull();
    expect(tabBox!.y).toBeGreaterThan(750);
    expect(tabBox!.y + tabBox!.height).toBeLessThanOrEqual(844);

    // Compact header keeps full details/views tucked until tapped.
    const detailsToggle = page.getByRole("button", {
      name: "Show paper details",
    });
    await expect(detailsToggle).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Canvas", exact: true }),
    ).toBeHidden();

    // Reader viewport takes the majority of the screen height.
    const readerPanel = page.getByRole("tabpanel", { name: "Reading" });
    const panelBox = await readerPanel.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(panelBox!.height).toBeGreaterThan(560);

    await expect(page).toHaveScreenshot(["product", "paper-phone.png"], {
      animations: "disabled",
      maxDiffPixelRatio: 0.06,
    });

    // Expanding paper details exposes Canvas/Original/Cite and closes on Escape.
    await detailsToggle.click();
    await expect(
      page.getByRole("link", { name: "Canvas", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("link", { name: "Canvas", exact: true }),
    ).toBeHidden();

    // Expanding reader tools exposes annotation and zoom controls cleanly.
    await toolsToggle.click();
    const highlight = page.getByRole("button", {
      name: "Highlight",
      exact: true,
    });
    await expect(highlight).toBeEnabled({ timeout: 30_000 });
    await expect(
      page.getByRole("button", { name: "Zoom in", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Hide reader tools" }).click();
    await expect(highlight).toBeHidden();

    // Switching to Chat via bottom tab keeps composer inside the viewport.
    await page.getByRole("tab", { name: "Chat", exact: true }).click();
    const sendButton = page.getByRole("button", { name: "Send", exact: true });
    await expect(sendButton).toBeVisible();
    const sendBox = await sendButton.boundingBox();
    expect(sendBox).not.toBeNull();
    expect(sendBox!.y + sendBox!.height).toBeLessThanOrEqual(844);

    await page.screenshot({
      path: testInfo.outputPath("paper-chat-phone-390.png"),
      animations: "disabled",
    });

    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  test("secondary pages fit 320px and 390px viewports without horizontal overflow", async ({
    page,
  }) => {
    await restoreMayaSession(page);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of [
        "/discover",
        "/graph",
        "/conversations",
        "/settings",
      ]) {
        await page.goto(route);
        await expect(
          page.getByRole("navigation", { name: "Libraries" }),
        ).toBeVisible();
        const fits = await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        );
        expect(fits, `${route} overflowed at ${width}px`).toBe(true);
      }
    }
  });
});
