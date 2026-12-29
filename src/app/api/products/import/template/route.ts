import writeXlsxFile, { type Row } from "write-excel-file/node";
import { requireApiSession } from "@/lib/auth";
import {
  IMPORT_TEMPLATE_HEADERS,
  IMPORT_TEMPLATE_SAMPLE_ROWS,
  buildImportTemplateCsv,
} from "@/lib/catalog/bulkImport";

export async function GET(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") || "xlsx").toLowerCase();

  if (format === "csv") {
    const csv = buildImportTemplateCsv();
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="bakery-pos-import-template.csv"',
      },
    });
  }

  const headerRow: Row = IMPORT_TEMPLATE_HEADERS.map((h) => ({
    value: h,
    fontWeight: "bold" as const,
  }));

  const dataRows: Row[] = IMPORT_TEMPLATE_SAMPLE_ROWS.map((row) =>
    row.map((cell) =>
      typeof cell === "number"
        ? { value: cell, type: Number }
        : { value: cell, type: String }
    )
  );

  const buffer = await writeXlsxFile([headerRow, ...dataRows], {
    sheet: "Products",
  }).toBuffer();

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="bakery-pos-import-template.xlsx"',
    },
  });
}
