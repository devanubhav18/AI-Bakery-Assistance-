import { readSheet } from "read-excel-file/node";
import { requireApiSession } from "@/lib/auth";
import {
  matrixToParsedRecords,
  parseCsvText,
  suggestColumnMapping,
} from "@/lib/catalog/bulkImport";

const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_IMPORT_ROWS = 5000;

export async function POST(request: Request) {
  const auth = await requireApiSession(["OWNER", "MANAGER"]);
  if (auth.errorResponse) return auth.errorResponse;

  const contentType = request.headers.get("content-type") || "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return Response.json(
          { error: "Please attach a .csv or .xlsx spreadsheet file." },
          { status: 400 }
        );
      }
      if (file.size > MAX_IMPORT_BYTES) {
        return Response.json(
          { error: "Import file must be 5 MB or smaller." },
          { status: 400 }
        );
      }

      const lowerName = file.name.toLowerCase();
      const buffer = Buffer.from(await file.arrayBuffer());

      if (lowerName.endsWith(".csv") || file.type.includes("csv") || file.type === "text/plain") {
        const parsed = parseCsvText(buffer.toString("utf8"));
        if (parsed.rows.length > MAX_IMPORT_ROWS) {
          return Response.json(
            { error: `Maximum ${MAX_IMPORT_ROWS} rows per import batch.` },
            { status: 400 }
          );
        }
        return Response.json({
          fileType: "csv",
          fileName: file.name,
          headers: parsed.headers,
          suggestedMapping: suggestColumnMapping(parsed.headers),
          rows: parsed.rows,
        });
      }

      if (
        lowerName.endsWith(".xlsx") ||
        file.type ===
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      ) {
        const sheetRows = await readSheet(buffer);
        const parsed = matrixToParsedRecords(sheetRows);
        if (parsed.rows.length > MAX_IMPORT_ROWS) {
          return Response.json(
            { error: `Maximum ${MAX_IMPORT_ROWS} rows per import batch.` },
            { status: 400 }
          );
        }
        return Response.json({
          fileType: "xlsx",
          fileName: file.name,
          headers: parsed.headers,
          suggestedMapping: suggestColumnMapping(parsed.headers),
          rows: parsed.rows,
        });
      }

      return Response.json(
        { error: "Unsupported file format. Upload a .csv or .xlsx file." },
        { status: 400 }
      );
    }

    const body = (await request.json()) as { csvText?: string };
    if (!body.csvText?.trim()) {
      return Response.json(
        { error: "Spreadsheet file or csvText is required." },
        { status: 400 }
      );
    }
    const parsed = parseCsvText(body.csvText);
    return Response.json({
      fileType: "csv",
      fileName: "pasted.csv",
      headers: parsed.headers,
      suggestedMapping: suggestColumnMapping(parsed.headers),
      rows: parsed.rows.slice(0, MAX_IMPORT_ROWS),
    });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? `Failed to parse spreadsheet: ${err.message}`
            : "Failed to parse spreadsheet.",
      },
      { status: 400 }
    );
  }
}
