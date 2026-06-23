import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { TruckStatus } from "@prisma/client";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { PREDEFINED_CLIENTS } from "@/lib/predefinedClients";
import { isPalettiseurLoadingType, isVracLoadingType, splitAndExpandLoadingTypes } from "@/lib/domain/loadingType";
import { TRUCK_REGISTRATION_QUANTITY_RANGE_MESSAGE, hasText, isTruckRegistrationQuantityInRange, isValidVracStatus, parseNumberOrNull, toTrimmedOrNull } from "@/lib/domain/validation";

type CreationBreakdownEntry = {
  qualite: string;
  quantite: number;
};

const FACTORY_ENTRY_ACTION = "FACTORY_ENTRY_CONFIRMED";
const LOGISTICS_VALIDATION_ACTION = "VALIDATION_LOGISTIQUE";

function getHistoryTime(historyLogs: Array<{ action: string; createdAt: Date }>, action: string): Date | null {
  return historyLogs.find((log) => log.action === action)?.createdAt || null;
}

function getLogisticsValidationTime(
  truck: { status: string; updatedAt: Date },
  historyLogs: Array<{ action: string; createdAt: Date }>
): Date | null {
  return getHistoryTime(historyLogs, LOGISTICS_VALIDATION_ACTION) || (truck.status === "VALIDE_LOGISTIQUE" ? truck.updatedAt : null);
}

function parseCreationBreakdown(value: unknown): { entries: CreationBreakdownEntry[]; error: string | null } {
  if (value === null || value === undefined || String(value).trim() === "") {
    return { entries: [], error: null };
  }

  let raw: unknown;
  if (Array.isArray(value)) {
    raw = value;
  } else {
    try {
      raw = JSON.parse(String(value));
    } catch {
      return { entries: [], error: "Détail des quantités invalide" };
    }
  }

  if (!Array.isArray(raw)) {
    return { entries: [], error: "Détail des quantités invalide" };
  }

  const entries: CreationBreakdownEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { entries: [], error: "Détail des quantités invalide" };
    }
    const row = item as Record<string, unknown>;
    const qualite = toTrimmedOrNull(row.qualite);
    const quantite = parseNumberOrNull(row.quantite);
    if (!qualite || quantite === null || quantite <= 0) {
      return { entries: [], error: "Détail des quantités invalide" };
    }
    entries.push({ qualite, quantite });
  }

  return { entries, error: null };
}

async function resolveNonVracClientForTruck(clientId: unknown, clientName: unknown) {
  if (clientId == null || clientId === "") return null;
  const idStr = String(clientId);
  const nameHint = typeof clientName === "string" ? clientName.trim() : "";

  if (idStr.startsWith("predefined-")) {
    const idx = parseInt(idStr.slice("predefined-".length), 10);
    if (!Number.isFinite(idx) || idx < 0 || idx >= PREDEFINED_CLIENTS.length) return null;
    const name = PREDEFINED_CLIENTS[idx];
    let row = await prisma.client.findFirst({ where: { name } });
    if (!row) row = await prisma.client.create({ data: { name } });
    return row;
  }

  if (idStr.startsWith("custom-")) {
    if (!nameHint) return null;
    let row = await prisma.client.findFirst({ where: { name: nameHint } });
    if (!row) row = await prisma.client.create({ data: { name: nameHint } });
    return row;
  }

  return prisma.client.findUnique({ where: { id: idStr } });
}

export async function GET(req: NextRequest) {
  console.log("=== GET /api/trucks START ===");
  
  const session = await getServerSession(authOptions);
  if (!session) {
    console.log("No session - returning 401");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") as TruckStatus | null;
  const clientId = searchParams.get("clientId");
  const loadingType = searchParams.get("loadingType");
  const dateFrom = searchParams.get("dateFrom");
  const dateTo = searchParams.get("dateTo");

  console.log("Query params:", { status, clientId, loadingType, dateFrom, dateTo });

  const where: any = {};
  if (status) where.status = status;
  if (clientId) where.clientId = clientId;
  if (loadingType) {
    const requestedTypes = splitAndExpandLoadingTypes(loadingType);

    console.log("Requested loading types:", requestedTypes);

    if (requestedTypes.length === 1) {
      where.loadingType = { equals: requestedTypes[0] };
    } else if (requestedTypes.length > 1) {
      where.OR = requestedTypes.map((type) => ({
        loadingType: { equals: type },
      }));
    }
  } else {
    // Default truck endpoint is for non-VRAC workflows.
    where.NOT = { loadingType: { equals: "vrac" } };
  }
  if (dateFrom || dateTo) {
    where.arrivalTime = {};
    if (dateFrom) where.arrivalTime.gte = new Date(dateFrom);
    if (dateTo) where.arrivalTime.lte = new Date(dateTo);
  }

  console.log("Database query where clause:", where);

  try {
    const trucks = await prisma.truck.findMany({
      where,
      orderBy: { arrivalTime: "desc" },
      include: {
        client: true,
        historyLogs: {
          where: { action: { in: [FACTORY_ENTRY_ACTION, LOGISTICS_VALIDATION_ACTION] } },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    console.log("Found trucks:", trucks.length);
    console.log("Trucks data:", trucks);

    const response = NextResponse.json(trucks.map(({ historyLogs, ...truck }) => ({
      ...truck,
      factoryEntryTime: getHistoryTime(historyLogs, FACTORY_ENTRY_ACTION),
      logisticsValidationTime: getLogisticsValidationTime(truck, historyLogs),
    })));
    console.log("Response created successfully");
    return response;
  } catch (error) {
    console.error("Database query error:", error);
    return NextResponse.json({ error: "Database query failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (session.user.role !== "AGENT_PORTE" && session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Seule la porte peut enregistrer un camion" }, { status: 403 });
  }

  try {
    const body = await req.json();
    console.log('=== POST /api/trucks - Request Body ===');
    console.log(JSON.stringify(body, null, 2));
    
    const {
      matricule,
      clientId,
      productType,
      quantity,
      appointmentTime,
      arrivalTime,
      loadingType,
      productBreakdown,
      bonDeLogon,
      quality,
      transporteur,
      nomConducteur,
      codeVAS,
      status: requestedStatus,
      commentaire,
      clientName,
    } = body;
    const isVrac = isVracLoadingType(loadingType);
    const isPalettiseur = isPalettiseurLoadingType(loadingType);
    const matriculeText = toTrimmedOrNull(matricule);

    // Validate required fields
    if (!matriculeText) {
      console.error('Missing required fields:', { matricule, clientId, quantity, loadingType });
      return NextResponse.json(
        { error: "Le matricule est obligatoire" },
        { status: 400 }
      );
    }

    if (isVrac) {
      if (!hasText(transporteur) || !hasText(nomConducteur) || !hasText(codeVAS) || !hasText(requestedStatus)) {
        return NextResponse.json(
          { error: "Missing VRAC fields: transporteur, nomConducteur, codeVAS, status" },
          { status: 400 }
        );
      }
      if (!isValidVracStatus(requestedStatus)) {
        return NextResponse.json({ error: "Invalid VRAC status" }, { status: 400 });
      }
    }

    let quantityNumber = 0;
    let resolvedClient: any = null;
    const bonDeLogonText = isVrac ? null : toTrimmedOrNull(bonDeLogon);

    if (!isVrac) {
      if (!hasText(clientId)) {
        return NextResponse.json({ error: "Le client est obligatoire" }, { status: 400 });
      }

      if (!bonDeLogonText) {
        return NextResponse.json({ error: "Le bon de commande est obligatoire" }, { status: 400 });
      }

      const parsedQuantity = parseNumberOrNull(quantity);
      if (parsedQuantity === null || !isTruckRegistrationQuantityInRange(parsedQuantity)) {
        return NextResponse.json({ error: TRUCK_REGISTRATION_QUANTITY_RANGE_MESSAGE }, { status: 400 });
      }
      quantityNumber = parsedQuantity;

      const breakdown = parseCreationBreakdown(productBreakdown);
      if (breakdown.error) {
        return NextResponse.json({ error: breakdown.error }, { status: 400 });
      }

      if (breakdown.entries.length > 0) {
        if (!isPalettiseur) {
          for (const entry of breakdown.entries) {
            if (!isTruckRegistrationQuantityInRange(entry.quantite)) {
              return NextResponse.json(
                { error: `${entry.qualite}: ${TRUCK_REGISTRATION_QUANTITY_RANGE_MESSAGE}` },
                { status: 400 }
              );
            }
          }
        }

        const totalFromBreakdown = breakdown.entries.reduce((sum, entry) => sum + entry.quantite, 0);
        if (!isTruckRegistrationQuantityInRange(totalFromBreakdown)) {
          return NextResponse.json(
            { error: `Quantite totale: ${TRUCK_REGISTRATION_QUANTITY_RANGE_MESSAGE}` },
            { status: 400 }
          );
        }

        if (Math.abs(quantityNumber - totalFromBreakdown) > 0.001) {
          return NextResponse.json(
            { error: "La quantité totale ne correspond pas au détail des qualités" },
            { status: 400 }
          );
        }
      }

      resolvedClient = await resolveNonVracClientForTruck(clientId, clientName);
      if (!resolvedClient) {
        return NextResponse.json({ error: "Client invalide" }, { status: 400 });
      }
    }

    // Build the data object dynamically - only include productType if provided
    const serverArrivalTime = new Date();
    const truckData: any = {
      matricule: matriculeText,
      quantity: quantityNumber,
      appointmentTime: appointmentTime ? new Date(appointmentTime) : null,
      arrivalTime: isVrac && arrivalTime ? new Date(arrivalTime) : serverArrivalTime,
      loadingType: loadingType || null,
      quality: isVrac ? null : quality || null,
      productBreakdown: isVrac ? null : productBreakdown || null,
      bonDeLogon: isVrac ? null : bonDeLogonText,
      status: isVrac ? requestedStatus : TruckStatus.EN_ATTENTE,
      codeVAS: isVrac ? String(codeVAS) : null,
      commentaires: isVrac
        ? [transporteur, nomConducteur, commentaire].filter(Boolean).join(" | ") || null
        : null,
    };

    if (!isVrac && resolvedClient) {
      truckData.client = { connect: { id: resolvedClient.id } };
    }

    // Only include productType if it's explicitly provided
    if (!isVrac && productType) {
      truckData.productType = productType;
      console.log('Including productType:', productType);
    } else {
      console.log('productType not provided, will use quality or leave null');
    }

    console.log('=== Truck Data to Create ===');
    console.log(JSON.stringify(truckData, null, 2));

    const truck = await prisma.truck.create({
      data: truckData,
      include: { client: true },
    });

    console.log('✓ Truck created successfully:', truck.id);

    await prisma.historyLog.create({
      data: {
        action: "CREATION_CAMION",
        details: `Camion ${matriculeText} cree par ${session.user.name}`,
        userId: session.user.id,
        truckId: truck.id,
      },
    });

    // Notify expedition and logistique about new truck
    await (prisma as any).notification.createMany({
      data: [
        {
          title: "Nouveau camion arrive",
          message: isVrac
            ? `Camion VRAC ${matriculeText} (${transporteur})`
            : `Camion ${matriculeText} attend autorisation porte`,
          type: "INFO",
          truckMatricule: matriculeText,
          action: "CREATION_CAMION",
          targetRole: "AGENT_EXPEDITION",
        },
        {
          title: "Nouveau camion en attente",
          message: isVrac
            ? `Camion VRAC ${matriculeText} (${transporteur})`
            : `Camion ${matriculeText} - ${quality || productType || "Ciment"} ${quantityNumber}T`,
          type: "INFO",
          truckMatricule: matriculeText,
          action: "CREATION_CAMION",
          targetRole: "AGENT_LOGISTIQUE",
        },
      ],
    });

    console.log('✓ Notifications created');
    return NextResponse.json(truck, { status: 201 });
    
  } catch (error: any) {
    console.error('=== ERROR in POST /api/trucks ===');
    console.error('Error type:', error.constructor.name);
    console.error('Error message:', error.message);
    console.error('Error code:', error.code);
    console.error('Full error:', error);
    
    // Check for specific Prisma errors
    if (error.code === 'P2002') {
      console.error('UNIQUE CONSTRAINT FAILED:', error.meta);
      return NextResponse.json(
        { 
          error: "Truck with this matricule already exists",
          details: "Un camion avec ce matricule existe déjà",
          code: error.code,
          field: error.meta?.target
        },
        { status: 409 }
      );
    }
    
    if (error.code === 'P2003') {
      console.error('FOREIGN KEY CONSTRAINT FAILED:', error.meta);
      return NextResponse.json(
        { 
          error: "Invalid client reference",
          details: "Référence client invalide",
          code: error.code,
          field: error.meta?.field_name
        },
        { status: 400 }
      );
    }
    
    // Return detailed error for debugging
    return NextResponse.json(
      { 
        error: "Failed to create truck",
        details: error.message,
        code: error.code,
        meta: error.meta,
        type: error.constructor.name
      },
      { status: 500 }
    );
  }
}
