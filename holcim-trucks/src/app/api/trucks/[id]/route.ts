import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isKnownTruckStatus, isTerminatedTruckStatus, normalizeTruckStatus } from "@/lib/domain/truckStatus";
import { isVracLoadingType } from "@/lib/domain/loadingType";
import { chargeTruckPatchWorkflow, finalizeTruckPatchWorkflow, paymentBlockPatchWorkflow, startLoadingTruckPatchWorkflow, validateLogisticsTruckPatchWorkflow, validateTruckTransition } from "@/lib/domain/truckWorkflow";
import { analyzePalettiseurPayload } from "@/lib/domain/palettiseur";

const SERVER_MANAGED_TIMESTAMP_FIELDS = [
  "arrivalTime",
  "gateOpenedAt",
  "factoryEntryTime",
  "logisticsValidationTime",
  "loadingStart",
  "loadingEnd",
  "finalizedAt",
  "authorizationTime",
  "entryTime",
  "loadingStartTime",
  "loadingEndTime",
  "exitTime",
  "createdAt",
  "updatedAt",
] as const;

function getServerManagedTimestampField(body: Record<string, unknown>) {
  return SERVER_MANAGED_TIMESTAMP_FIELDS.find((field) => Object.prototype.hasOwnProperty.call(body, field));
}

const LOGISTICS_ORDER_EDIT_FIELDS = [
  "remarks",
  "productType",
  "quantity",
  "loadingType",
  "quality",
  "productBreakdown",
  "bonDeLogon",
] as const;

const PAYMENT_EDIT_FIELDS = ["paymentBlocked"] as const;
const LOGISTICS_EDIT_FIELDS = [...LOGISTICS_ORDER_EDIT_FIELDS, ...PAYMENT_EDIT_FIELDS] as const;
const STATUS_ONLY_FIELDS = ["status"] as const;
const LOGISTICS_VALIDATION_FIELDS = ["status", ...LOGISTICS_EDIT_FIELDS] as const;

function hasOwn(body: Record<string, unknown>, key: string) {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function pickFields(body: Record<string, unknown>, fields: readonly string[]) {
  const data: Record<string, unknown> = {};
  for (const field of fields) {
    if (hasOwn(body, field)) data[field] = body[field];
  }
  return data;
}

function canRole(role: string | null | undefined, allowed: string[]) {
  return role === "ADMIN" || allowed.includes(String(role || ""));
}

function getDisallowedField(body: Record<string, unknown>, allowedFields: readonly string[]) {
  const allowed = new Set(allowedFields);
  return Object.keys(body).find((field) => !allowed.has(field));
}

function hasAnyField(body: Record<string, unknown>, fields: readonly string[]) {
  return fields.some((field) => hasOwn(body, field));
}

function getAllowedPatchFields(hasRequestedStatus: boolean, requestedStatus: string) {
  if (!hasRequestedStatus) return LOGISTICS_EDIT_FIELDS;
  if (requestedStatus === "VALIDE_LOGISTIQUE") return LOGISTICS_VALIDATION_FIELDS;
  return STATUS_ONLY_FIELDS;
}

function isPaymentOnlyPatch(body: Record<string, unknown>) {
  const keys = Object.keys(body);
  return keys.length === 1 && keys[0] === "paymentBlocked";
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const truck = await prisma.truck.findUnique({
    where: { id },
    include: { client: true, historyLogs: { include: { user: true }, orderBy: { createdAt: "desc" } } },
  });

  if (!truck) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(truck);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const rawBody = await req.json();
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return NextResponse.json({ error: "Corps de requête invalide" }, { status: 400 });
  }
  const body = rawBody as Record<string, unknown>;
  const hasRequestedStatus = hasOwn(body, "status");
  const requestedStatus = normalizeTruckStatus(typeof body.status === "string" ? body.status : "");

  const serverManagedTimestampField = getServerManagedTimestampField(body);
  if (serverManagedTimestampField) {
    return NextResponse.json(
      { error: `Le champ ${serverManagedTimestampField} est généré automatiquement par le serveur` },
      { status: 400 }
    );
  }

  // Only logistics agents can modify payment block status
  if (body.paymentBlocked !== undefined && session.user.role !== "AGENT_LOGISTIQUE" && session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Only logistics agents can modify payment block status" }, { status: 403 });
  }
  if (hasOwn(body, "paymentBlocked") && typeof body.paymentBlocked !== "boolean") {
    return NextResponse.json({ error: "Le champ paymentBlocked doit être booléen" }, { status: 400 });
  }

  const existingTruck = await prisma.truck.findUnique({
    where: { id },
    include: { client: true },
  });

  if (!existingTruck) {
    return NextResponse.json({ error: "Truck not found" }, { status: 404 });
  }

  const previousStatus = normalizeTruckStatus(existingTruck.status);
  const role = session.user.role;
  const isVracTruck = isVracLoadingType(existingTruck.loadingType);

  if (hasRequestedStatus && !isKnownTruckStatus(requestedStatus)) {
    return NextResponse.json({ error: "Statut camion invalide" }, { status: 400 });
  }

  const disallowedField = getDisallowedField(body, getAllowedPatchFields(hasRequestedStatus, requestedStatus));
  if (disallowedField) {
    return NextResponse.json(
      { error: `Le champ ${disallowedField} n'est pas autorisé pour cette action` },
      { status: 400 }
    );
  }

  if (isVracTruck) {
    return NextResponse.json({ error: "Utilisez les endpoints du workflow VRAC pour modifier un camion VRAC" }, { status: 400 });
  }

  if (hasRequestedStatus) {
    if (requestedStatus === "ACCES_AUTORISE") {
      return NextResponse.json({ error: "Utilisez l'endpoint d'ouverture de porte" }, { status: 400 });
    }

    if (requestedStatus === "EN_ATTENTE") {
      return NextResponse.json({ error: "Retour au statut en attente non autorisé" }, { status: 422 });
    }

    const transition = validateTruckTransition(existingTruck, requestedStatus, "STATUS_PATCH");
    if (!transition.valid) {
      return NextResponse.json({ error: transition.error }, { status: transition.status });
    }

    const allowedByStatus: Record<string, string[]> = {
      VALIDE_LOGISTIQUE: ["AGENT_LOGISTIQUE"],
      EN_CHARGEMENT: ["AGENT_EXPEDITION"],
      CHARGE: ["AGENT_EXPEDITION"],
      TERMINE: ["AGENT_LOGISTIQUE"],
    };
    const allowedRoles = allowedByStatus[requestedStatus] || [];
    if (allowedRoles.length === 0 || !canRole(role, allowedRoles)) {
      return NextResponse.json({ error: "Rôle non autorisé pour cette transition" }, { status: 403 });
    }
  } else if (!canRole(role, ["AGENT_LOGISTIQUE"])) {
    return NextResponse.json({ error: "Seule la logistique peut modifier les informations camion" }, { status: 403 });
  } else {
    const hasOrderEdit = hasAnyField(body, LOGISTICS_ORDER_EDIT_FIELDS);
    const hasPaymentEdit = hasAnyField(body, PAYMENT_EDIT_FIELDS);

    if (previousStatus === "TERMINE") {
      return NextResponse.json({ error: "Un camion terminé ne peut plus être modifié" }, { status: 422 });
    }

    if (hasOrderEdit && previousStatus !== "ACCES_AUTORISE" && previousStatus !== "VALIDE_LOGISTIQUE") {
      return NextResponse.json(
        { error: "Les informations de commande ne peuvent être modifiées qu'avant ou pendant la validation logistique" },
        { status: 422 }
      );
    }

    if (!hasOrderEdit && !hasPaymentEdit) {
      return NextResponse.json({ error: "Aucun champ modifiable fourni" }, { status: 400 });
    }
  }

  const valueFromPatchOrTruck = (key: string) =>
    Object.prototype.hasOwnProperty.call(body, key) ? body[key] : (existingTruck as any)[key];
  const palettiseurAudit = analyzePalettiseurPayload({
    loadingType: valueFromPatchOrTruck("loadingType"),
    quantity: valueFromPatchOrTruck("quantity"),
    quality: valueFromPatchOrTruck("quality"),
    productType: valueFromPatchOrTruck("productType"),
    productBreakdown: valueFromPatchOrTruck("productBreakdown"),
  });
  if (palettiseurAudit.warnings.length > 0) {
    console.warn("[Palettiseur audit]", {
      truckId: id,
      matricule: existingTruck.matricule,
      warnings: palettiseurAudit.warnings,
      totalFromBreakdown: palettiseurAudit.totalFromBreakdown,
      entriesCount: palettiseurAudit.entries.length,
    });
  }

  let truck;
  if (requestedStatus === "TERMINE") {
    const result = await finalizeTruckPatchWorkflow({
      prisma: prisma as any,
      truckId: id,
      data: { status: "TERMINE" },
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    truck = result.data;
  } else if (requestedStatus === "CHARGE") {
    const result = await chargeTruckPatchWorkflow({
      prisma: prisma as any,
      truckId: id,
      data: { status: "CHARGE" },
      previousStatus: existingTruck.status,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    truck = result.data;
  } else if (requestedStatus === "EN_CHARGEMENT") {
    const result = await startLoadingTruckPatchWorkflow({
      prisma: prisma as any,
      truckId: id,
      data: { status: "EN_CHARGEMENT" },
      previousStatus: existingTruck.status,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    truck = result.data;
  } else if (requestedStatus === "VALIDE_LOGISTIQUE") {
    const result = await validateLogisticsTruckPatchWorkflow({
      prisma: prisma as any,
      truckId: id,
      data: { ...pickFields(body, LOGISTICS_EDIT_FIELDS), status: "VALIDE_LOGISTIQUE" },
      previousStatus: existingTruck.status,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    truck = result.data;
  } else {
    const updateData = pickFields(body, LOGISTICS_EDIT_FIELDS);
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: "Aucun champ modifiable fourni" }, { status: 400 });
    }

    truck = await prisma.truck.update({
      where: { id },
      data: updateData,
      include: { client: true },
    });
  }

  const isFinalizationPatch = requestedStatus === "TERMINE" && previousStatus !== "TERMINE";
  const isLogisticsValidationPatch = requestedStatus === "VALIDE_LOGISTIQUE" && previousStatus !== "VALIDE_LOGISTIQUE";
  const isLoadingStartPatch = requestedStatus === "EN_CHARGEMENT" && previousStatus !== "EN_CHARGEMENT";
  const isLoadingEndPatch = requestedStatus === "CHARGE" && previousStatus !== "CHARGE";
  const historyAction = isFinalizationPatch
    ? "FINALISATION_CAMION"
    : isLogisticsValidationPatch
    ? "VALIDATION_LOGISTIQUE"
    : isLoadingStartPatch
    ? "DEBUT_CHARGEMENT"
    : isLoadingEndPatch
    ? "FIN_CHARGEMENT"
    : "MODIFICATION_CAMION";
  const historyDetails = isFinalizationPatch
    ? `Camion ${truck.matricule} finalise par ${session.user.name}`
    : isLogisticsValidationPatch
    ? `Camion ${truck.matricule} valide par logistique (${session.user.name})`
    : isLoadingStartPatch
    ? `Chargement demarre pour camion ${truck.matricule} par ${session.user.name}`
    : isLoadingEndPatch
    ? `Chargement termine pour camion ${truck.matricule} par ${session.user.name}`
    : `Camion ${truck.matricule} modifie par ${session.user.name}`;

  if (!isPaymentOnlyPatch(body)) {
    await prisma.historyLog.create({
      data: {
        action: historyAction,
        details: historyDetails,
        userId: session.user.id,
        truckId: truck.id,
      },
    });
  }

  // Status change notifications
  const nextStatus = normalizeTruckStatus(typeof body.status === "string" ? body.status : "");
  if (body.status && nextStatus !== normalizeTruckStatus(existingTruck.status)) {
  }

  // Payment block notifications
  if (body.paymentBlocked !== undefined) {
    const paymentResult = await paymentBlockPatchWorkflow({
      prisma: prisma as any,
      truck,
      previousPaymentBlocked: (existingTruck as any).paymentBlocked,
      nextPaymentBlocked: body.paymentBlocked as boolean,
      user: session.user,
    });

    if (!paymentResult.ok) {
      return NextResponse.json({ error: paymentResult.error }, { status: paymentResult.status });
    }
  }

  return NextResponse.json(truck);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  const truck = await prisma.truck.findUnique({ where: { id } });
  if (!truck) {
    return NextResponse.json({ error: "Camion non trouvé" }, { status: 404 });
  }

  if (!isTerminatedTruckStatus(truck.status)) {
    return NextResponse.json(
      { error: "Seuls les camions terminés peuvent être supprimés" },
      { status: 400 }
    );
  }

  await prisma.historyLog.updateMany({
    where: { truckId: id },
    data: { truckId: null },
  });

  await prisma.truck.delete({ where: { id } });

  return NextResponse.json({
    success: true,
    message: `Camion ${truck.matricule} supprimé`,
  });
}
