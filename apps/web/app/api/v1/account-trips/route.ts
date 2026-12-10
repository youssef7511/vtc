import type { NextRequest } from "next/server";
import { accountHistory, accountReportFilters, driverReport } from "@/lib/tn/account-reports";
import { handleError, reply, requireAccount, RequestError } from "@/lib/tn/http";

export async function GET(request: NextRequest) {
  try {
    const account = await requireAccount(request);
    const query = request.nextUrl.searchParams;
    const filters = accountReportFilters.safeParse(Object.fromEntries(query));
    if (!filters.success) throw new RequestError(400, "Vérifiez la période, la date ou le numéro de page.");
    const { page, day, period } = filters.data;
    return reply(query.get("view") === "report" ? await driverReport(account, page, day, period) : await accountHistory(account, page));
  } catch (error) {
    return handleError(error);
  }
}
