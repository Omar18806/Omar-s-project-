import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { completeVracWorkflow } from "@/lib/domain/truckWorkflow";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = String(session.user.role || "");
  if (role !== "AGENT_LOGISTIQUE" && role !== "ADMIN") {
    return NextResponse.json({ error: "Accès logistique requis" }, { status: 403 });
  }

  try {
    const resolvedParams = await params;

    const result = await completeVracWorkflow({
      prisma: prisma as any,
      truckId: resolvedParams.id,
      user: session.user,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.data);
  } catch (error) {
    console.error("Error completing truck loading:", error);
    return NextResponse.json(
      { error: "Erreur lors de la finalisation du chargement" },
      { status: 500 }
    );
  }
}
