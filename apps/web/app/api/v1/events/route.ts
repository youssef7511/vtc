import type { NextRequest } from "next/server";
import { handleError, requireAccount, RequestError } from "@/lib/tn/http";
import { reserveLiveSlot, subscribeLiveUpdates } from "@/lib/tn/live";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const account = await requireAccount(request);
    const releaseSlot = reserveLiveSlot(account.id);
    if (!releaseSlot) throw new RequestError(429, "Trop de connexions en direct.");
    const encoder = new TextEncoder();
    let push = () => {};
    const unsubscribe = await subscribeLiveUpdates(account, () => push()).catch(() => {
      releaseSlot();
      throw new RequestError(503, "Les mises à jour en direct sont momentanément indisponibles.");
    });
    let cleanup = () => { unsubscribe(); releaseSlot(); };
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const refresh = encoder.encode("event: refresh\ndata: update\n\n");
        let stopped = false;
        const write = (message: Uint8Array) => {
          if (!stopped && (controller.desiredSize ?? 0) > 0) controller.enqueue(message);
        };
        let pending: ReturnType<typeof setTimeout> | undefined;
        push = () => {
          pending ??= setTimeout(() => {
            pending = undefined;
            write(refresh);
          }, 350);
        };
        const stop = () => {
          if (stopped) return;
          cleanup();
          controller.close();
        };
        const keepalive = setInterval(() => write(encoder.encode(": keepalive\n\n")), 12_000);
        const expire = setTimeout(stop, 60_000);
        cleanup = () => {
          if (stopped) return;
          stopped = true;
          clearInterval(keepalive);
          clearTimeout(expire);
          clearTimeout(pending);
          request.signal.removeEventListener("abort", stop);
          push = () => {};
          unsubscribe();
          releaseSlot();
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
