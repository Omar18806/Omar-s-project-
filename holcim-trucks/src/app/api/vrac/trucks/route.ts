import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasText, isValidDateInput, isValidVracStatus } from "@/lib/domain/validation";

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = String(session.user.role || "");
  if (role !== "AGENT_PORTE" && role !== "ADMIN") {
    return NextResponse.json({ error: "Accès porte requis" }, { status: 403 });
  }

  try {
    const { matricule, transporteur, nomConducteur, arrivalTime, status, codeVAS } = await request.json();

    if (!hasText(matricule) || !hasText(transporteur) || !hasText(nomConducteur) || !hasText(arrivalTime)) {
      return NextResponse.json(
        { error: "Les champs matricule, transporteur, nom conducteur et heure d'arrivée sont obligatoires" },
        { status: 400 }
      );
    }

    const details = [
      `Transporteur: ${String(transporteur).trim()}`,
      `Conducteur: ${String(nomConducteur).trim()}`,
    ];
    if (!isValidDateInput(arrivalTime)) {
      return NextResponse.json({ error: "Heure d'arrivée invalide" }, { status: 400 });
    }
    const parsedArrival = new Date(arrivalTime);

    if (status && !isValidVracStatus(status)) {
      return NextResponse.json({ error: "Statut VRAC invalide" }, { status: 400 });
    }

    const truck = await prisma.truck.create({
      data: {
        matricule,
        quantity: 0, // VRAC trucks have 0 quantity by default
        commentaires: details.join(" | "),
        status: status || "EN_ATTENTE",
        loadingType: "vrac",
        codeVAS: codeVAS ? String(codeVAS).trim() : null,
        arrivalTime: parsedArrival,
      },
    });

    await prisma.historyLog.create({
      data: {
        action: "CREATION_VRAC",
        details: `Camion VRAC ${String(matricule).trim()} cree par ${session.user.name}`,
        userId: session.user.id,
        truckId: truck.id,
      },
    });

    return NextResponse.json(truck, { 
      status: 201,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  } catch (error) {
    console.error("Error creating truck:", error);
    return NextResponse.json(
      { error: "Erreur lors de la création du camion" },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = String(session.user.role || "");
  if (!["AGENT_LOGISTIQUE", "AGENT_EXPEDITION", "ADMIN"].includes(role)) {
    return NextResponse.json({ error: "Accès VRAC non autorisé" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");

    const where: any = { loadingType: "vrac" };
    if (status) where.status = status;

    const trucks = await prisma.truck.findMany({
      where,
      orderBy: {
        arrivalTime: "desc",
      },
      take: 50,
    });

    return NextResponse.json(trucks, {
      headers: {
        'Content-Type': 'application/json',
      },
    });
  } catch (error) {
    console.error("Error fetching trucks:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération des camions" },
      { status: 500 }
    );
  }
}
