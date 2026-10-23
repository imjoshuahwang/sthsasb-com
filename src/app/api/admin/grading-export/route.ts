import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { toCsv, withBom } from "@/components/admin/csv";
import { DataRejection } from "@/lib/data/errors";

const HEADERS = ["student name", "email", "grade_level", "period", "hours", "grade letter", "target met"];

export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.isStaff) return new Response("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
  const params = new URL(request.url).searchParams;
  const periodName = params.get("period") ?? "";
  if (!periodName) return new Response("Choose a grading period.", { status: 400 });
  try {
    const rows = await db.exportPeriodGrades({ periodName, includeInactive: params.get("includeInactive") === "1", actor: session.email });
    const csv = rows.length ? toCsv(rows) : HEADERS.join(",");
    const slug = periodName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "period";
    return new Response(withBom(csv), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="asb-grades-${slug}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof DataRejection) return new Response(error.message, { status: 400 });
    throw error;
  }
}
