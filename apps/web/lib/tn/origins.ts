export function nativeOrigin(origin: string | null) {
  return origin && (process.env.KOURS_NATIVE_ORIGINS ?? "").split(",").some((value) => value.trim() === origin)
    ? origin : null;
}
