import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { nativeRequest, type NativeTransport } from "@/lib/tn/client";

const api = import.meta.env.VITE_KOURS_API_URL;
const usbDebug = Capacitor.getPlatform() === "android" && /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/?$/.test(api ?? "");

// The Android WebView can restrict requests to loopback. Use the native bridge for the USB test server.
const loopbackTransport: NativeTransport = async (url, options) => {
  options.signal?.throwIfAborted();
  const response = await CapacitorHttp.request({
    url, method: options.method, headers: Object.fromEntries(new Headers(options.headers)),
    data: typeof options.body === "string" ? JSON.parse(options.body) : undefined,
    responseType: "json", connectTimeout: 8000, readTimeout: 12000, disableRedirects: true,
  });
  options.signal?.throwIfAborted();
  return { status: response.status, ok: response.status >= 200 && response.status < 300, json: async () => response.data };
};

export function riderRequest<T>(endpoint: string, token?: string | null, body?: Record<string, unknown>, signal?: AbortSignal) {
  return nativeRequest<T>(api, endpoint, token, body, signal, usbDebug ? loopbackTransport : undefined);
}
