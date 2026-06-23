import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

type FinishedTruckForSort = {
  id: string;
  exitTime: Date | null;
  loadingEnd: Date | null;
  updatedAt: Date;
  createdAt: Date;
};

type FinalizationLog = {
  action: string;
  createdAt: Date;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
};

const FACTORY_ENTRY_ACTION = "FACTORY_ENTRY_CONFIRMED";
const LOGISTICS_VALIDATION_ACTION = "VALIDATION_LOGISTIQUE";

function operationTimestampMs(t: FinishedTruckForSort): number {
  return (
    t.exitTime?.getTime() ??
    t.loadingEnd?.getTime() ??
    t.updatedAt.getTime() ??
    t.createdAt.getTime()
  );
}

function getFinalizationAttribution(historyLogs: FinalizationLog[]) {
  const explicit = historyLogs.find(
    (log) => (log.action === "FINALISATION_CAMION" || log.action === "FINALISATION_VRAC") && log.user
  );
  const fallback = historyLogs.find(
    (log) => log.action === "MODIFICATION_CAMION" && (log.user?.role === "AGENT_EXPEDITION" || log.user?.role === "ADMIN")
  );
  const log = explicit || fallback;

  return {
    finalizedBy: log?.user || null,
    finalizedAt: log?.createdAt || null,
    finalizationSource: explicit ? "explicit" : fallback ? "legacy-history" : null,
  };
}

function getFactoryEntryTime(historyLogs: FinalizationLog[]) {
  return historyLogs.find((log) => log.action === FACTORY_ENTRY_ACTION)?.createdAt || null;
}

function getLogisticsValidationTime(historyLogs: FinalizationLog[]) {
  return historyLogs.find((log) => log.action === LOGISTICS_VALIDATION_ACTION)?.createdAt || null;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const trucks = await prisma.truck.findMany({
      where: {
        status: "TERMINE",
      },
      include: {
        client: true,
        historyLogs: {
          where: {
            action: { in: ["FINALISATION_CAMION", "FINALISATION_VRAC", "MODIFICATION_CAMION", FACTORY_ENTRY_ACTION, LOGISTICS_VALIDATION_ACTION] },
          },
          include: {
            user: {
              select: { id: true, name: true, email: true, role: true },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    const sorted = trucks
      .sort((a, b) => {
        const diff = operationTimestampMs(b) - operationTimestampMs(a);
        if (diff !== 0) return diff;

        const createdDiff = b.createdAt.getTime() - a.createdAt.getTime();
        if (createdDiff !== 0) return createdDiff;

        return b.id.localeCompare(a.id);
      })
      .slice(0, 100)
      .map(({ historyLogs, ...truck }) => ({
        ...truck,
        ...getFinalizationAttribution(historyLogs),
        factoryEntryTime: getFactoryEntryTime(historyLogs),
        logisticsValidationTime: getLogisticsValidationTime(historyLogs),
      }));

    return NextResponse.json(sorted);
  } catch (error) {
    console.error("Error fetching finished trucks:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération des camions terminés" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user?.email || "" },
  });
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const finishedTrucks = await prisma.truck.findMany({
      where: { status: "TERMINE" },
      select: { id: true, matricule: true },
    });

    if (finishedTrucks.length === 0) {
      return NextResponse.json({ message: "Aucun camion terminé à supprimer", deletedCount: 0 });
    }

    const ids = finishedTrucks.map((t) => t.id);

    await prisma.historyLog.updateMany({
      where: { truckId: { in: ids } },
      data: { truckId: null },
    });

    await prisma.truck.deleteMany({
      where: { id: { in: ids } },
    });

    return NextResponse.json({
      message: `${finishedTrucks.length} camion(s) terminé(s) supprimé(s)`,
      deletedCount: finishedTrucks.length,
      deletedMatricules: finishedTrucks.map((t) => t.matricule),
    });
  } catch (error) {
    console.error("Error deleting finished trucks:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression des camions terminés" },
      { status: 500 }
    );
  }
}
