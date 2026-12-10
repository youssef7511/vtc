export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export type NativeTransport = (url: string, options: RequestInit) => Promise<Pick<Response, "status" | "ok" | "json">>;

export async function nativeRequest<T>(
  base: string | undefined, endpoint: string, token?: string | null, body?: Record<string, unknown>, signal?: AbortSignal,
  transport: NativeTransport = fetch,
): Promise<T> {
  if (!base) throw new ApiError(0, "Configurez l’adresse HTTPS du serveur Kours.");
  const response = await transport(`${base.replace(/\/$/, "")}/api/v1/${endpoint}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
    credentials: "omit",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new ApiError(response.status, data?.error || "Service momentanément indisponible.");
  return data as T;
}
