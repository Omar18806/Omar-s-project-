import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeVracWorkflow } from "@/lib/domain/truckWorkflow";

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
    if (!resolvedParams.id) {
      return NextResponse.json(
        { error: "ID parameter is missing" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const { codeVAS, quality, commentaire } = body;
    const vas = String(codeVAS || "").trim();
    if (!vas) {
      return NextResponse.json({ error: "Le champ codeVAS est obligatoire" }, { status: 400 });
    }

    let derivedQuality: string | null = null;
    if (vas === "55") derivedQuality = "CPJ_55";
    if (vas === "55+") derivedQuality = "CPJ_55_PLUS";
    const selectedQuality = derivedQuality || (quality ? String(quality) : null);
    if (!selectedQuality) {
      return NextResponse.json(
        { error: "La qualité est obligatoire pour ce code VAS" },
        { status: 400 }
      );
    }

    const result = await authorizeVracWorkflow({
      prisma: prisma as any,
      truckId: resolvedParams.id,
      codeVAS: vas,
      quality: selectedQuality,
      commentaire,
      user: session.user,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.data);
  } catch (error) {
    console.error("Error authorizing truck:", error);
    return NextResponse.json(
      { error: "Erreur lors de l'autorisation du camion" },
      { status: 500 }
    );
  }
}
