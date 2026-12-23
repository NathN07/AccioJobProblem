import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    ok: true,
    service: "dellivery-ndr-rescue",
    milestone: "M1",
    timestamp: new Date().toISOString(),
  });
}
