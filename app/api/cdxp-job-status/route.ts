import { NextResponse } from "next/server";
import { fetchCdxpJobStatus } from "@/lib/ssisDb";

export async function GET() {
  try {
    const data = await fetchCdxpJobStatus();
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: `Failed to fetch SSIS job status: ${message}` }, { status: 500 });
  }
}
