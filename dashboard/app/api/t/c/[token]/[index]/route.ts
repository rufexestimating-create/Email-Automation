// PUBLIC: click-tracking redirect. The target URL comes from our own database (saved when the email was sent),
// never from the request, so this cannot be abused as an open redirect.
export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getLinkTarget, recordEvent } from "@/lib/tracking";

export async function GET(req: NextRequest, { params }: { params: { token: string; index: string } }) {
  const index = Number(params.index);
  try {
    const target = await getLinkTarget(params.token, index);
    if (!target) return new NextResponse("Link not found", { status: 404 });
    await recordEvent(params.token, "click", index, req.headers.get("user-agent") ?? "").catch((e) => console.error("click:", e));
    return NextResponse.redirect(target, 302);
  } catch (e) {
    console.error("click redirect:", e);
    return new NextResponse("Link not found", { status: 404 });
  }
}
