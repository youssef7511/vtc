import type { NextRequest } from "next/server";
import { handleError, reply, requestJson, requireAccount, RequestError } from "@/lib/tn/http";
import { revenueFilters, revenueReport } from "@/lib/tn/revenue";
import { recordFareSchema, runCommand } from "@/lib/tn/trips";

async function requireOperations(request: NextRequest) {
  const account = await requireAccount(request);
  if (account.role !== "ADMIN" && !(account.role === "OPERATOR" && account.operatorId)) {
    throw new RequestError(403, "Accès réservé aux opérations.");
  }
  return account;
}

export async function GET(request: NextRequest) {
  try {
    const account = await requireOperations(request);
    const filters = revenueFilters.safeParse(Object.fromEntries(request.nextUrl.searchParams));
    if (!filters.success) throw new RequestError(400, "Vérifiez le chauffeur et la période sélectionnée.");
    return reply(await revenueReport(filters.data, account.role === "OPERATOR" ? account.operatorId! : undefined));
  } catch (error) { return handleError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const account = await requireOperations(request);
    const command = recordFareSchema.safeParse(await requestJson(request));
    if (!command.success) throw new RequestError(400, "Vérifiez le montant et le moyen de paiement.");
    await runCommand(account.id, command.data);
    return reply({ ok: true });
  } catch (error) { return handleError(error); }
}
