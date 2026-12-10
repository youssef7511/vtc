import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const files = { icon: "icon-kours.svg", logo: "logo-kours.svg", "logo-dark": "logo-kours-dark.svg" } as const;

export async function GET(_request: Request, context: RouteContext<"/api/demo/brand/[asset]">) {
  const { asset } = await context.params;
  if (!Object.hasOwn(files, asset)) return new Response(null, { status: 404 });

  const svg = await readFile(resolve(process.cwd(), "../../branding", files[asset as keyof typeof files]), "utf8");
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
}
