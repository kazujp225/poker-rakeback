import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(__dirname, "..");
const HEADER_LABELS = [
  "プレイヤー",
  "店舗",
  "種別",
  "付与予定",
  "現在残高",
  "プロモ参加期限",
  "作成日時",
  "反映予定",
  "備考",
  "操作",
] as const;

const COLUMN_KINDS = [
  "identity",
  "wide",
  "status",
  "default",
  "default",
  "wide",
  "datetime",
  "datetime",
  "wide",
  "action",
] as const;

const CELL_VALUES = [
  "テストプレイヤー / qa-player@example.test",
  "QAテスト店舗",
  "手動付与",
  "1,234,567pt",
  "9,876,543pt",
  "QAプロモーション / 〜 2026/08/31",
  "2026/08/18 17:45",
  "2026/08/19 00:00",
  "QA確認用の備考",
  "詳細",
] as const;

async function mountPointDetailTable(page: Page, width: number) {
  await page.setViewportSize({ width, height: 915 });
  const sessionReady = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/session" &&
      response.status() === 200,
    { timeout: 60_000 },
  );
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await sessionReady;
  await page.evaluate(
    ({ labels, kinds, values }) => {
      document.body.style.overflow = "hidden";
      document.body.innerHTML = `
        <div class="fixed inset-0 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="本日付与予定の明細"
            class="flex w-full max-w-7xl flex-col rounded-[3px]"
            style="background:#1a1d21;max-height:90dvh"
          >
            <div class="flex shrink-0 items-start justify-between gap-4 px-4 pb-4 pt-5 sm:px-6">
              <h3 class="min-w-0 text-[18px] font-bold text-[#E5E7EB]">本日付与予定の明細</h3>
              <button aria-label="閉じる">×</button>
            </div>
            <div data-modal-body class="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-2 sm:px-6">
              <div class="min-w-0 max-w-full">
                <div class="data-table-shell data-table-shell--wide max-w-full overflow-hidden border border-[#2A2E36] rounded-[3px] bg-transparent">
                  <table class="data-table-responsive data-table-responsive--wide point-detail-table--promotion w-full table-auto text-[13px] sm:text-[14px]">
                    <thead class="bg-[#22262E]">
                      <tr>
                        ${labels.map((label, index) => `
                          <th data-column-kind="${kinds[index]}" class="text-left px-3 h-11 font-bold text-[#E5E7EB] whitespace-nowrap text-[12px] sm:text-[13px]">
                            ${label}
                          </th>
                        `).join("")}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        ${labels.map((label, index) => `
                          <td
                            data-label="${label}"
                            data-column-kind="${kinds[index]}"
                            class="${index === 3 || index === 4 || index === 9 ? "text-right" : ""}"
                          >
                            <div class="data-table-cell-content">
                              ${index === 5
                                ? `<div>QAプロモーション</div><div data-expiry-date class="whitespace-nowrap">〜 2026/08/31</div>`
                                : index === 9
                                  ? `<a href="#player-detail">${values[index]}</a>`
                                  : values[index]}
                            </div>
                          </td>
                        `).join("")}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            <div class="flex shrink-0 justify-end border-t border-[#2A2E36] px-4 py-4 sm:px-6">
              <button>閉じる</button>
            </div>
          </div>
        </div>
      `;
    },
    { labels: [...HEADER_LABELS], kinds: [...COLUMN_KINDS], values: [...CELL_VALUES] },
  );
  return page.getByRole("dialog", { name: "本日付与予定の明細" });
}

test("dashboardの10列明細がwide-scroll variantへ配線されている", () => {
  const dashboardSource = readFileSync(
    path.join(REPO_ROOT, "src/app/(admin)/admin/dashboard/page.tsx"),
    "utf8",
  );
  const tableSource = readFileSync(
    path.join(REPO_ROOT, "src/components/ui/table.tsx"),
    "utf8",
  );

  expect(dashboardSource).toContain("wideScrollable={showPromotionDetails}");
  expect(dashboardSource).toContain('"point-detail-table--promotion"');
  expect(tableSource).toContain('wideScrollable && "data-table-shell--wide"');
  expect(tableSource).toContain('wideScrollable && "data-table-responsive--wide"');
});

test("本日付与予定モーダルの日時・期限ヘッダーが重ならない", async ({ page }) => {
  const dialog = await mountPointDetailTable(page, 1440);
  await expect(dialog).toBeVisible();

  const result = await dialog.evaluate((dialogElement, labels) => {
    const visibleHeaders = labels.map((label) => {
      const header = Array.from(dialogElement.querySelectorAll<HTMLElement>("th"))
        .find((candidate) => candidate.textContent?.trim() === label);
      if (!header) throw new Error(`header not found: ${label}`);

      const rect = header.getBoundingClientRect();
      const style = getComputedStyle(header);
      return {
        label,
        left: rect.left,
        right: rect.right,
        whiteSpace: style.whiteSpace,
        wordBreak: style.wordBreak,
        overflowWrap: style.overflowWrap,
        clientWidth: header.clientWidth,
        scrollWidth: header.scrollWidth,
      };
    });
    const shell = dialogElement.querySelector<HTMLElement>(".data-table-shell");
    if (!shell) throw new Error("table shell not found");
    const expiryDate = dialogElement.querySelector<HTMLElement>("[data-expiry-date]");
    if (!expiryDate) throw new Error("expiry date not found");
    const cellStyle = (label: string) => {
      const cell = dialogElement.querySelector<HTMLElement>(`td[data-label="${label}"]`);
      const content = cell?.querySelector<HTMLElement>(".data-table-cell-content");
      if (!cell || !content) throw new Error(`cell not found: ${label}`);
      return {
        whiteSpace: getComputedStyle(content).whiteSpace,
        textAlign: getComputedStyle(cell).textAlign,
        wordBreak: getComputedStyle(content).wordBreak,
        overflowWrap: getComputedStyle(content).overflowWrap,
      };
    };

    return {
      headers: visibleHeaders,
      overlaps: visibleHeaders.slice(1).flatMap((current, index) => {
        const previous = visibleHeaders[index];
        return previous.right > current.left + 1
          ? [`${previous.label} -> ${current.label}`]
          : [];
      }),
      bodyOverflow: document.documentElement.scrollWidth - window.innerWidth,
      dialogOverflow: dialogElement.scrollWidth - dialogElement.clientWidth,
      tableOverflowX: getComputedStyle(shell).overflowX,
      tableOverflow: shell.scrollWidth - shell.clientWidth,
      amountCells: [cellStyle("付与予定"), cellStyle("現在残高")],
      datetimeCells: [cellStyle("作成日時"), cellStyle("反映予定")],
      expiryCell: cellStyle("プロモ参加期限"),
      expiryDateWhiteSpace: getComputedStyle(expiryDate).whiteSpace,
      actionCell: cellStyle("操作"),
    };
  }, [...HEADER_LABELS]);

  expect(result.headers.map((header) => header.whiteSpace)).toEqual(
    HEADER_LABELS.map(() => "nowrap"),
  );
  expect(result.headers.every((header) => header.wordBreak === "keep-all")).toBe(true);
  expect(result.headers.every((header) => header.overflowWrap === "normal")).toBe(true);
  expect(result.headers.every((header) => header.scrollWidth <= header.clientWidth + 1)).toBe(true);
  expect(result.overlaps).toEqual([]);
  expect(result.bodyOverflow).toBeLessThanOrEqual(2);
  expect(result.dialogOverflow).toBeLessThanOrEqual(2);
  expect(["auto", "scroll"]).toContain(result.tableOverflowX);
  expect(result.tableOverflow).toBeGreaterThan(2);
  expect(result.amountCells.every((cell) => cell.whiteSpace === "nowrap")).toBe(true);
  expect(result.amountCells.every((cell) => cell.textAlign === "right")).toBe(true);
  expect(result.amountCells.every((cell) => cell.wordBreak === "keep-all")).toBe(true);
  expect(result.amountCells.every((cell) => cell.overflowWrap === "normal")).toBe(true);
  expect(result.datetimeCells.every((cell) => cell.whiteSpace === "nowrap")).toBe(true);
  expect(result.expiryCell.whiteSpace).toBe("normal");
  expect(result.expiryDateWhiteSpace).toBe("nowrap");
  expect(result.actionCell.whiteSpace).toBe("nowrap");
});

for (const width of [375, 412]) {
  test(`本日付与予定モーダルが${width}pxでカード表示になり画面外にはみ出さない`, async ({ page }) => {
    const dialog = await mountPointDetailTable(page, width);
    await expect(dialog).toBeVisible();

    const layout = await dialog.evaluate((dialogElement) => {
      const rect = dialogElement.getBoundingClientRect();
      const tableHead = dialogElement.querySelector<HTMLElement>("thead");
      const tableShell = dialogElement.querySelector<HTMLElement>(".data-table-shell");
      const emptyRow = dialogElement.querySelector<HTMLElement>("tbody tr");
      const cells = Array.from(dialogElement.querySelectorAll<HTMLElement>("tbody td"));
      const modalBody = dialogElement.querySelector<HTMLElement>("[data-modal-body]");
      if (!modalBody) throw new Error("modal body not found");
      const bodyRect = modalBody.getBoundingClientRect();
      return {
        left: rect.left,
        right: rect.right,
        bodyOverflow: document.documentElement.scrollWidth - window.innerWidth,
        dialogOverflow: dialogElement.scrollWidth - dialogElement.clientWidth,
        tableHeadWidth: tableHead?.getBoundingClientRect().width ?? -1,
        tableOverflowX: tableShell ? getComputedStyle(tableShell).overflowX : "missing",
        tableOverflow: tableShell ? tableShell.scrollWidth - tableShell.clientWidth : -1,
        rowDisplay: emptyRow ? getComputedStyle(emptyRow).display : "missing",
        cellDisplays: cells.map((cell) => getComputedStyle(cell).display),
        overflowingCells: cells.flatMap((cell) => {
          const cellRect = cell.getBoundingClientRect();
          const content = cell.querySelector<HTMLElement>(".data-table-cell-content");
          return cellRect.left < bodyRect.left - 1 || cellRect.right > bodyRect.right + 1 ||
            (content ? content.scrollWidth > content.clientWidth + 2 : false)
            ? [cell.dataset.label ?? "unknown"]
            : [];
        }),
      };
    });

    expect(layout.left).toBeGreaterThanOrEqual(0);
    expect(layout.right).toBeLessThanOrEqual(width);
    expect(layout.bodyOverflow).toBeLessThanOrEqual(2);
    expect(layout.dialogOverflow).toBeLessThanOrEqual(2);
    expect(layout.tableHeadWidth).toBeLessThanOrEqual(1);
    expect(["auto", "scroll"]).toContain(layout.tableOverflowX);
    expect(layout.tableOverflow).toBeLessThanOrEqual(2);
    expect(layout.rowDisplay).toBe("block");
    expect(layout.cellDisplays.every((display) => display === "grid")).toBe(true);
    expect(layout.overflowingCells).toEqual([]);
  });
}
