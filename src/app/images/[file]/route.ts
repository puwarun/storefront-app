import { readImage } from "@/services/images";

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const bytes = await readImage((await params).file, new URL(request.url).searchParams.has("s"));
  if (!bytes) return new Response(null, { status: 404 });
  // The name is random and the content behind it never changes.
  return new Response(new Uint8Array(bytes), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" } });
}
