// 档期导出工具：
// - 真·Excel（.xlsx，基于 SheetJS，支持多 sheet、列宽、中文不乱码）
// - CSV 兜底（带 UTF-8 BOM，Excel 直接打开中文不乱码）
// - PDF（打印窗口另存）

import * as XLSX from "xlsx";

export type Cell = string | number;

export interface SheetSpec {
  name: string;
  titles?: string[];
  header: string[];
  rows: Cell[][];
}

export interface PdfSection {
  heading: string;
  header: string[];
  rows: Cell[][];
}

function downloadBlob(content: BlobPart, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function escapeCsv(value: Cell): string {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(rows: Cell[][]): string {
  return rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n");
}

// 导出为 Excel 可直接打开的 CSV（带 UTF-8 BOM）。titleLines 作为顶部说明行。
export function exportCsv(filename: string, titleLines: string[], header: string[], rows: Cell[][]) {
  const all: Cell[][] = [
    ...titleLines.map((line) => [line]),
    header.length ? [""] : [],
    header,
    ...rows,
  ];
  downloadBlob("﻿" + toCsv(all), filename, "text/csv;charset=utf-8");
}

function escapeHtml(value: Cell): string {
  return String(value ?? "").replace(/[&<>]/g, (match) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[match] as string));
}

// 导出为 PDF：打开新窗口渲染表格并触发打印（用户可在打印对话框选择“存储为 PDF”）。
export function exportPrintPdf(title: string, subtitle: string, header: string[], rows: Cell[][]) {
  exportPrintPdfMulti(title, subtitle, [{ heading: "", header, rows }]);
}

// 多段 PDF：一次导出多个表格区块（如档期看板的“今日项目 / 风险 / 拍摄机会”）。
export function exportPrintPdfMulti(title: string, subtitle: string, sections: PdfSection[]) {
  const win = window.open("", "_blank");
  if (!win) {
    alert("导出失败：浏览器拦截了弹出窗口，请允许本站点弹出窗口后重试。");
    return;
  }
  const sectionHtml = sections
    .filter((section) => section.heading || section.rows.length)
    .map((section) => {
      const thead = `<tr>${section.header.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr>`;
      const tbody = section.rows
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
        .join("");
      const heading = section.heading ? `<h3 class="section-title">${escapeHtml(section.heading)}</h3>` : "";
      return `${heading}<table><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
    })
    .join("");
  win.document.write(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; color: #1d1d1f; padding: 24px 28px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .subtitle { color: #6b7280; font-size: 13px; margin: 0 0 18px; }
  .section-title { font-size: 14px; margin: 22px 0 8px; padding-left: 9px; border-left: 3px solid #0071e3; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; margin-bottom: 10px; }
  th, td { border: 1px solid #d2d2d7; padding: 6px 8px; text-align: left; vertical-align: top; }
  thead th { background: #f5f5f7; font-weight: 600; }
  tbody tr:nth-child(even) { background: #fafafa; }
  @media print {
    body { padding: 0; }
    @page { margin: 12mm; }
  }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p class="subtitle">${escapeHtml(subtitle)}</p>
  ${sectionHtml}
  <script>window.onload = function () { window.print(); };<\\/script>
</body>
</html>`);
  win.document.close();
}

function colWidthFor(header: string[], rows: Cell[][], index: number): XLSX.ColInfo {
  let max = String(header[index] ?? "").length;
  for (const row of rows) {
    const length = String(row[index] ?? "").length;
    if (length > max) max = length;
  }
  return { wch: Math.min(60, Math.max(8, max + 2)) };
}

// 导出单个 sheet 的 .xlsx。
export function exportXlsx(filename: string, titles: string[], header: string[], rows: Cell[][], sheetName = "Sheet1") {
  exportWorkbook(filename, [{ name: sheetName, titles, header, rows }]);
}

// 导出多 sheet 的 .xlsx 工作簿（如档期看板：今日项目 / 风险 / 拍摄机会 三个 sheet）。
export function exportWorkbook(filename: string, sheets: SheetSpec[]) {
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const data: Cell[][] = [...(sheet.titles || []).map((line) => [line]), sheet.header, ...sheet.rows];
    const worksheet = XLSX.utils.aoa_to_sheet(data as unknown as any[][]);
    (worksheet as unknown as { "!cols": XLSX.ColInfo[] })["!cols"] = sheet.header.map((_, index) => colWidthFor(sheet.header, sheet.rows, index));
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(workbook, filename.toLowerCase().endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}
