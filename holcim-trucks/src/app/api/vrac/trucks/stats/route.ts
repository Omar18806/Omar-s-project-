import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = String(session.user.role || "");
  if (!["AGENT_LOGISTIQUE", "AGENT_EXPEDITION", "ADMIN"].includes(role)) {
    return NextResponse.json({ error: "Accès suivi VRAC requis" }, { status: 403 });
  }

  try {
    const vracWhere = { loadingType: "vrac" as const };
    const [totalTrucks, enAttente, enChargement, termines, allTrucks] = await Promise.all([
      prisma.truck.count({ where: vracWhere }),
      prisma.truck.count({ where: { ...vracWhere, status: "EN_ATTENTE" } }),
      prisma.truck.count({ where: { ...vracWhere, status: "EN_CHARGEMENT" } }),
      prisma.truck.count({ where: { ...vracWhere, status: "TERMINE" } }),
      prisma.truck.findMany({
        where: vracWhere,
        orderBy: { arrivalTime: "desc" },
        take: 100,
      }),
    ]);

    // Calculate average waiting time
    const waitingTimes = allTrucks
      .filter(truck => truck.authorizationTime)
      .map(truck => {
        const arrival = new Date(truck.arrivalTime).getTime();
        const authorization = new Date(truck.authorizationTime!).getTime();
        return (authorization - arrival) / (1000 * 60); // minutes
      });

    const avgWaitingTime = waitingTimes.length > 0 
      ? Math.round(waitingTimes.reduce((a, b) => a + b, 0) / waitingTimes.length)
      : 0;

    // Calculate average loading time
    const loadingTimes = allTrucks
      .filter(truck => truck.loadingStartTime && truck.exitTime)
      .map(truck => {
        const start = new Date(truck.loadingStartTime!).getTime();
        const end = new Date(truck.exitTime!).getTime();
        return (end - start) / (1000 * 60); // minutes
      });

    const avgLoadingTime = loadingTimes.length > 0
      ? Math.round(loadingTimes.reduce((a, b) => a + b, 0) / loadingTimes.length)
      : 0;

    const stats = {
      totalTrucks,
      enAttente,
      enChargement,
      termines,
      avgWaitingTime,
      avgLoadingTime,
    };

    return NextResponse.json(stats, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (error) {
    console.error("Error fetching stats:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération des statistiques" },
      { status: 500 }
    );
  }
}
