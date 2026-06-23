import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { isVracLoadingType } from "@/lib/domain/loadingType";
import { normalizeTruckStatus } from "@/lib/domain/truckStatus";

const FACTORY_ENTRY_ACTION = "FACTORY_ENTRY_CONFIRMED";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = session.user?.role;
  if (role !== "AGENT_PORTE" && role !== "ADMIN") {
    return NextResponse.json({ error: "Accès porte requis" }, { status: 403 });
  }

  const { id } = await params;
  const truck = await prisma.truck.findUnique({
    where: { id },
    include: { client: true },
  });

  if (!truck) {
    return NextResponse.json({ error: "Camion non trouvé" }, { status: 404 });
  }

  if (isVracLoadingType(truck.loadingType)) {
    return NextResponse.json({ error: "Confirmation entrée usine non applicable au workflow VRAC" }, { status: 400 });
  }

  if (normalizeTruckStatus(truck.status) !== "ACCES_AUTORISE") {
    return NextResponse.json({ error: "Le camion doit être en accès autorisé" }, { status: 400 });
  }

  const existing = await prisma.historyLog.findFirst({
    where: { truckId: id, action: FACTORY_ENTRY_ACTION },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    return NextResponse.json({
      success: true,
      alreadyConfirmed: true,
      factoryEntryTime: existing.createdAt,
    });
  }

  const log = await prisma.historyLog.create({
    data: {
      action: FACTORY_ENTRY_ACTION,
      details: `Entrée usine confirmée pour camion ${truck.matricule} par ${session.user.name}`,
      userId: session.user.id,
      truckId: truck.id,
    },
  });

  return NextResponse.json({
    success: true,
    alreadyConfirmed: false,
    factoryEntryTime: log.createdAt,
  });
}
