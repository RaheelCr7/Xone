import ExcelJS from "exceljs";
import { expect, it } from "vitest";

it("keeps Excel exports readable after archive dependency security updates", async () => {
  const source = new ExcelJS.Workbook();
  source.addWorksheet("Allocation").addRows([["Person", "Project", "Share"], ["Example employee", "Example project", 50]]);
  const bytes = await source.xlsx.writeBuffer();
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(bytes);
  const sheet = reopened.getWorksheet("Allocation")!;
  expect(sheet.getCell("A2").value).toBe("Example employee");
  expect(sheet.getCell("C2").value).toBe(50);
});
