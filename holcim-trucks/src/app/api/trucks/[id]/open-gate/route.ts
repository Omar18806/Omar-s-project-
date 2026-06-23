import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { openGateWorkflow } from "@/lib/domain/truckWorkflow";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  console.log("=== OPEN GATE API START ===");
  
  const session = await getServerSession(authOptions);
  console.log("Session:", session);
  
  if (!session) {
    console.log("No session found - Unauthorized");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  console.log("Truck ID:", id);

  const result = await openGateWorkflow({
    prisma: prisma as any,
    truckId: id,
    user: session.user,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  console.log("Gate opening process completed successfully");
  return NextResponse.json(result.data);
}
