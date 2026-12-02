// PUBLIC: the 1x1 tracking pixel embedded in sent emails. Always answers with the image, even for unknown tokens.
export const dynamic = "force-dynamic";
import { NextRequest } from "next/server";
import { PIXEL_GIF, recordEvent } from "@/lib/tracking";

export async function GET(req: NextRequest, { params }: { params: { file: string } }) {
  const token = params.file.replace(/\.gif$/i, "");
  try {
    await recordEvent(token, "open", null, req.headers.get("user-agent") ?? "");
  } catch (e) {
    console.error("pixel:", e); // never break the image because of a database hiccup
  }
  return new Response(new Uint8Array(PIXEL_GIF), {
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(PIXEL_GIF.length),
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      Pragma: "no-cache",
    },
  });
}
