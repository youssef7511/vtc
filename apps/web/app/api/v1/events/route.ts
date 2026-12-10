import type { NextRequest } from "next/server";
import { handleError, requireAccount, RequestError } from "@/lib/tn/http";
import { subscribeLiveUpdates } from "@/lib/tn/live";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const account = await requireAccount(request);
    const encoder = new TextEncoder();
    let push = () => {};
    const unsubscribe = await subscribeLiveUpdates(account, () => push()).catch(() => {
      throw new RequestError(503, "Les mises à jour en direct sont momentanément indisponibles.");
    });
    let cleanup = unsubscribe;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const refresh = encoder.encode("event: refresh\ndata: update\n\n");
        let pending: ReturnType<typeof setTimeout> | undefined;
        push = () => {
          pending ??= setTimeout(() => {
            pending = undefined;
            controller.enqueue(refresh);
          }, 350);
        };
        const stop = () => {
          cleanup();
          controller.close();
        };
        const keepalive = setInterval(() => controller.enqueue(encoder.encode(": keepalive\n\n")), 12_000);
        const expire = setTimeout(stop, 60_000);
        cleanup = () => {
          clearInterval(keepalive);
          clearTimeout(expire);
          clearTimeout(pending);
          request.signal.removeEventListener("abort", stop);
          push = () => {};
          unsubscribe();
        };
        controller.enqueue(encoder.encode("retry: 2000\n\n"));
        controller.enqueue(refresh);
        request.signal.addEventListener("abort", stop, { once: true });
        if (request.signal.aborted) stop();
      },
      cancel() { cleanup(); },
    });
    return new Response(stream, { headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    } });
  } catch (error) { return handleError(error); }
}
