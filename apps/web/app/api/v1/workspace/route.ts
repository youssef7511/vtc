import type { NextRequest } from "next/server";
import { handleError, reply, requestJson, requireAccount, RequestError } from "@/lib/tn/http";
import { commandSchema, runCommand, workspace } from "@/lib/tn/trips";

async function accountForWorkspace(request: NextRequest) {
  const account = await requireAccount(request);
  const role = request.nextUrl.searchParams.get("role");
  if (role && role !== account.role) throw new RequestError(401, "Connectez-vous à cet espace pour continuer.");
  return account;
}

export async function GET(request: NextRequest) {
  try { return reply(await workspace(await accountForWorkspace(request))); }
  catch (error) { return handleError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const account = await accountForWorkspace(request);
    const parsed = commandSchema.safeParse(await requestJson(request));
    if (!parsed.success) throw new RequestError(400, "Action ou coordonnées invalides.");
    await runCommand(account.id, parsed.data);
    if (parsed.data.action === "location") return reply({ ok: true });
    return reply(await workspace(await accountForWorkspace(request)));
  } catch (error) { return handleError(error); }
}
