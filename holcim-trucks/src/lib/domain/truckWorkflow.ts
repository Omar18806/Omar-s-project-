import { isVracLoadingType } from "./loadingType";
import { normalizeTruckStatus } from "./truckStatus";

export type WorkflowTruck = {
  status: string;
  loadingType?: string | null;
  paymentBlocked?: boolean | null;
};

export type WorkflowCheck =
  | { valid: true }
  | { valid: false; error: string; status: number };

export type WorkflowResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

export type WorkflowUser = {
  id?: string | null;
  name?: string | null;
  role?: string | null;
};

export type WorkflowPrisma = {
  truck: {
    findUnique(args: unknown): Promise<any>;
    update(args: unknown): Promise<any>;
  };
  historyLog: {
    create(args: unknown): Promise<any>;
  };
  notification: {
    create(args: unknown): Promise<any>;
  };
};

export type WorkflowAction =
  | "OPEN_GATE"
  | "VALIDATE_LOGISTICS"
  | "START_LOADING"
  | "END_LOADING"
  | "FINALIZE"
  | "VRAC_AUTHORIZE"
  | "VRAC_COMPLETE"
  | "STATUS_PATCH";

const STANDARD_TRANSITIONS: Record<string, string[]> = {
  EN_ATTENTE: ["ACCES_AUTORISE"],
  ACCES_AUTORISE: ["VALIDE_LOGISTIQUE"],
  VALIDE_LOGISTIQUE: ["EN_CHARGEMENT"],
  EN_CHARGEMENT: ["CHARGE"],
  CHARGE: ["TERMINE"],
  TERMINE: [],
};

const VRAC_TRANSITIONS: Record<string, string[]> = {
  EN_ATTENTE: ["EN_CHARGEMENT", "ACCES_AUTORISE"],
  ACCES_AUTORISE: ["VALIDE_LOGISTIQUE"],
  VALIDE_LOGISTIQUE: ["EN_CHARGEMENT"],
  EN_CHARGEMENT: ["TERMINE"],
  CHARGE: ["TERMINE"],
  TERMINE: [],
};

export function getWorkflowTransitions(truck: WorkflowTruck): Record<string, string[]> {
  return isVracLoadingType(truck.loadingType) ? VRAC_TRANSITIONS : STANDARD_TRANSITIONS;
}

export function canTransitionTruck(truck: WorkflowTruck, nextStatus: string): boolean {
  const current = normalizeTruckStatus(truck.status);
  const next = normalizeTruckStatus(nextStatus);
  if (!current || !next) return false;
  if (current === next) return true;
  return (getWorkflowTransitions(truck)[current] || []).includes(next);
}

export function validateTruckTransition(
  truck: WorkflowTruck,
  nextStatus: string,
  action: WorkflowAction = "STATUS_PATCH"
): WorkflowCheck {
  if (!canTransitionTruck(truck, nextStatus)) {
    return {
      valid: false,
      status: 422,
      error: `Transition ${normalizeTruckStatus(truck.status)} -> ${normalizeTruckStatus(nextStatus)} interdite pour ${action}`,
    };
  }

  if (normalizeTruckStatus(nextStatus) === "EN_CHARGEMENT" && truck.paymentBlocked) {
    return {
      valid: false,
      status: 423,
      error: "Chargement impossible: paiement bloque",
    };
  }

  return { valid: true };
}

export function getOpenGateUpdateData() {
  return {
    status: "ACCES_AUTORISE",
    gateOpenedAt: new Date(),
  };
}

export function getStartLoadingUpdateData() {
  return {
    status: "EN_CHARGEMENT",
    loadingStart: new Date(),
  };
}

export function getEndLoadingUpdateData() {
  return {
    status: "CHARGE",
    loadingEnd: new Date(),
  };
}

export function getFinalizeUpdateData() {
  return {
    status: "TERMINE",
  };
}

export function getVracAuthorizeUpdateData(params: {
  codeVAS: string;
  quality: string;
  commentaire?: string | null;
  existingCommentaires?: string | null;
}) {
  const now = new Date();
  return {
    quality: params.quality,
    codeVAS: params.codeVAS,
    commentaires: params.commentaire ? String(params.commentaire) : params.existingCommentaires,
    authorizationTime: now,
    status: "EN_CHARGEMENT",
    entryTime: now,
    loadingStartTime: now,
  };
}

export function getVracCompleteUpdateData() {
  const now = new Date();
  return {
    loadingEndTime: now,
    exitTime: now,
    status: "TERMINE",
  };
}

export async function openGateWorkflow(params: {
  prisma: WorkflowPrisma;
  truckId: string;
  user: WorkflowUser;
}): Promise<WorkflowResult<any>> {
  const { prisma, truckId, user } = params;

  if (user.role !== "AGENT_EXPEDITION" && user.role !== "ADMIN") {
    return { ok: false, error: "Only expedition agents can open the gate", status: 403 };
  }

  const truck = await prisma.truck.findUnique({
    where: { id: truckId },
    include: { client: true },
  });

  if (!truck) {
    return { ok: false, error: "Truck not found", status: 404 };
  }

  const transition = validateTruckTransition(truck, "ACCES_AUTORISE", "OPEN_GATE");
  if (!transition.valid) {
    return {
      ok: false,
      error: "Gate can only be opened for trucks in 'En attente' status",
      status: 400,
    };
  }

  const updatedTruck = await prisma.truck.update({
    where: { id: truckId },
    data: getOpenGateUpdateData() as any,
    include: { client: true },
  });

  await prisma.historyLog.create({
    data: {
      action: "OUVERTURE_PORTE",
      details: `Porte ouverte pour camion ${truck.matricule} par ${user.name}`,
      userId: user.id,
      truckId: truck.id,
    },
  });

  await prisma.notification.create({
    data: {
      title: "Acces autorise",
      message: `Camion ${truck.matricule} (${truck.client?.name || truck.transporteur || "-"}) - ${truck.productType || truck.quality || "VRAC"} ${truck.quantity}T. Vous pouvez autoriser l'entree.`,
      type: "SUCCESS",
      truckMatricule: truck.matricule,
      action: "OUVERTURE_PORTE",
      targetRole: "AGENT_PORTE",
    },
  });

  return { ok: true, data: updatedTruck };
}

export async function authorizeVracWorkflow(params: {
  prisma: WorkflowPrisma;
  truckId: string;
  codeVAS: string;
  quality: string;
  commentaire?: string | null;
  user?: WorkflowUser | null;
}): Promise<WorkflowResult<any>> {
  const { prisma, truckId, codeVAS, quality, commentaire, user } = params;

  const existingTruck = await prisma.truck.findUnique({
    where: { id: truckId },
  });

  if (!existingTruck) {
    return { ok: false, error: "Camion non trouvé", status: 404 };
  }

  if (!isVracLoadingType(existingTruck.loadingType)) {
    return { ok: false, error: "Ce camion n'appartient pas au workflow VRAC", status: 400 };
  }

  const transition = validateTruckTransition(existingTruck, "EN_CHARGEMENT", "VRAC_AUTHORIZE");
  if (!transition.valid) {
    return { ok: false, error: transition.error, status: transition.status };
  }

  const truck = await prisma.truck.update({
    where: { id: truckId },
    data: getVracAuthorizeUpdateData({
      codeVAS,
      quality,
      commentaire,
      existingCommentaires: existingTruck.commentaires,
    }) as any,
  });

  await prisma.historyLog.create({
    data: {
      action: "AUTORISATION_VRAC",
      details: `Camion VRAC ${truck.matricule} autorisé pour chargement`,
      userId: user?.id || null,
      truckId: truck.id,
    },
  });

  await prisma.notification.create({
    data: {
      title: "Camion VRAC autorise",
      message: `Camion VRAC ${truck.matricule} autorise pour chargement (${quality}).`,
      type: "SUCCESS",
      truckMatricule: truck.matricule,
      action: "VRAC_AUTHORIZE",
      targetRole: "AGENT_LOGISTIQUE",
    },
  });

  return { ok: true, data: truck };
}

export async function completeVracWorkflow(params: {
  prisma: WorkflowPrisma;
  truckId: string;
  user?: WorkflowUser | null;
}): Promise<WorkflowResult<any>> {
  const { prisma, truckId, user } = params;

  const existingTruck = await prisma.truck.findUnique({
    where: { id: truckId },
  });

  if (!existingTruck) {
    return { ok: false, error: "Camion non trouvé", status: 404 };
  }

  if (!isVracLoadingType(existingTruck.loadingType)) {
    return { ok: false, error: "Ce camion n'appartient pas au workflow VRAC", status: 400 };
  }

  const transition = validateTruckTransition(existingTruck, "TERMINE", "VRAC_COMPLETE");
  if (!transition.valid) {
    return { ok: false, error: transition.error, status: transition.status };
  }

  const truck = await prisma.truck.update({
    where: { id: truckId },
    data: getVracCompleteUpdateData() as any,
  });

  await prisma.historyLog.create({
    data: {
      action: "FINALISATION_VRAC",
      details: `Chargement VRAC terminé pour camion ${truck.matricule}`,
      userId: user?.id || null,
      truckId: truck.id,
    },
  });

  await prisma.notification.create({
    data: {
      title: "Chargement VRAC termine",
      message: `Le chargement VRAC du camion ${truck.matricule} est termine.`,
      type: "SUCCESS",
      truckMatricule: truck.matricule,
      action: "VRAC_COMPLETE",
      targetRole: "AGENT_EXPEDITION",
    },
  });

  return { ok: true, data: truck };
}

export async function finalizeTruckPatchWorkflow(params: {
  prisma: WorkflowPrisma;
  truckId: string;
  data: Record<string, unknown>;
}): Promise<WorkflowResult<any>> {
  const { prisma, truckId, data } = params;

  if (normalizeTruckStatus(String(data.status || "")) !== "TERMINE") {
    return { ok: false, error: "Invalid finalize workflow target", status: 400 };
  }

  const truck = await prisma.truck.update({
    where: { id: truckId },
    data: { status: "TERMINE" },
    include: { client: true },
  });

  return { ok: true, data: truck };
}

export async function chargeTruckPatchWorkflow(params: {
  prisma: WorkflowPrisma;
  truckId: string;
  data: Record<string, unknown>;
  previousStatus: string;
}): Promise<WorkflowResult<any>> {
  const { prisma, truckId, data, previousStatus } = params;

  if (normalizeTruckStatus(String(data.status || "")) !== "CHARGE") {
    return { ok: false, error: "Invalid charge workflow target", status: 400 };
  }

  const updateData: Record<string, unknown> = { status: "CHARGE" };
  if (normalizeTruckStatus(previousStatus) !== "CHARGE") {
    updateData.loadingEnd = new Date();
  }

  const truck = await prisma.truck.update({
    where: { id: truckId },
    data: updateData,
    include: { client: true },
  });

  if (normalizeTruckStatus(previousStatus) !== "CHARGE") {
    await prisma.notification.create({
      data: {
        title: "Chargement termine",
        message: `Le chargement du camion ${truck.matricule} (${(truck as any).client.name}) est termine.`,
        type: "SUCCESS",
        truckMatricule: truck.matricule,
        action: "CHARGE",
        targetRole: "AGENT_LOGISTIQUE",
      },
    });
  }

  return { ok: true, data: truck };
}

export async function startLoadingTruckPatchWorkflow(params: {
  prisma: WorkflowPrisma;
  truckId: string;
  data: Record<string, unknown>;
  previousStatus: string;
}): Promise<WorkflowResult<any>> {
  const { prisma, truckId, data, previousStatus } = params;

  if (normalizeTruckStatus(String(data.status || "")) !== "EN_CHARGEMENT") {
    return { ok: false, error: "Invalid start loading workflow target", status: 400 };
  }

  const updateData: Record<string, unknown> = { status: "EN_CHARGEMENT" };
  if (normalizeTruckStatus(previousStatus) !== "EN_CHARGEMENT") {
    updateData.loadingStart = new Date();
  }

  const truck = await prisma.truck.update({
    where: { id: truckId },
    data: updateData,
    include: { client: true },
  });

  if (normalizeTruckStatus(previousStatus) !== "EN_CHARGEMENT") {
    await prisma.notification.create({
      data: {
        title: "Chargement commence",
        message: `Le chargement du camion ${truck.matricule} (${(truck as any).client.name}) a commence.`,
        type: "INFO",
        truckMatricule: truck.matricule,
        action: "EN_CHARGEMENT",
        targetRole: "AGENT_LOGISTIQUE",
      },
    });
  }

  return { ok: true, data: truck };
}

export async function validateLogisticsTruckPatchWorkflow(params: {
  prisma: WorkflowPrisma;
  truckId: string;
  data: Record<string, unknown>;
  previousStatus: string;
}): Promise<WorkflowResult<any>> {
  const { prisma, truckId, data, previousStatus } = params;

  if (normalizeTruckStatus(String(data.status || "")) !== "VALIDE_LOGISTIQUE") {
    return { ok: false, error: "Invalid logistics validation workflow target", status: 400 };
  }

  const truck = await prisma.truck.update({
    where: { id: truckId },
    data,
    include: { client: true },
  });

  if (normalizeTruckStatus(previousStatus) !== "VALIDE_LOGISTIQUE") {
    await prisma.notification.create({
      data: {
        title: "Camion valide",
        message: `Camion ${truck.matricule} (${(truck as any).client.name}) a ete valide par logistique. Pret pour le chargement.`,
        type: "SUCCESS",
        truckMatricule: truck.matricule,
        action: "VALIDE_LOGISTIQUE",
        targetRole: "AGENT_EXPEDITION",
      },
    });
  }

  return { ok: true, data: truck };
}

export async function paymentBlockPatchWorkflow(params: {
  prisma: WorkflowPrisma;
  truck: any;
  previousPaymentBlocked: boolean | null | undefined;
  nextPaymentBlocked: boolean | null | undefined;
  user?: WorkflowUser | null;
}): Promise<WorkflowResult<null>> {
  const { prisma, truck, previousPaymentBlocked, nextPaymentBlocked, user } = params;

  if (nextPaymentBlocked === undefined || nextPaymentBlocked === previousPaymentBlocked) {
    return { ok: true, data: null };
  }

  const clientName = (truck as any).client?.name || "Client inconnu";

  if (nextPaymentBlocked) {
    await prisma.historyLog.create({
      data: {
        action: "PAYMENT_BLOCKED",
        details: `Camion ${truck.matricule} (${clientName}) bloque pour probleme de paiement par ${user?.name || "system"}`,
        userId: user?.id || null,
        truckId: truck.id,
      },
    });

    await prisma.notification.create({
      data: {
        title: "Camion bloque",
        message: `Camion ${truck.matricule} (${clientName}) est bloque pour probleme de paiement. Chargement suspendu.`,
        type: "ERROR",
        truckMatricule: truck.matricule,
        action: "PAYMENT_BLOCKED",
        targetRole: "AGENT_EXPEDITION",
      },
    });
  } else {
    await prisma.historyLog.create({
      data: {
        action: "PAYMENT_UNBLOCKED",
        details: `Camion ${truck.matricule} (${clientName}) debloque par ${user?.name || "system"}`,
        userId: user?.id || null,
        truckId: truck.id,
      },
    });

    await prisma.notification.create({
      data: {
        title: "Camion debloque",
        message: `Camion ${truck.matricule} (${clientName}) a ete debloque par logistique. Le chargement peut reprendre.`,
        type: "SUCCESS",
        truckMatricule: truck.matricule,
        action: "PAYMENT_UNBLOCKED",
        targetRole: "AGENT_EXPEDITION",
      },
    });
  }

  return { ok: true, data: null };
}
