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
    const trucks = await prisma.truck.findMany({
      where: {
        status: "TERMINE",
        loadingType: "vrac",
      },
      orderBy: {
        exitTime: "desc"
      },
      take: 100
    });

    return NextResponse.json(trucks, {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (error) {
    console.error("Error fetching finished trucks:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération des camions terminés" },
      { 
        status: 500,
        headers: {
          'Content-Type': 'application/json',
        },
      }
    );
  }
}
