import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { prisma } from "@/lib/prisma";
import { authOptions } from "@/lib/auth";

const FACTORY_ENTRY_ACTION = "FACTORY_ENTRY_CONFIRMED";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const role = session.user?.role;
  if (role !== "AGENT_PORTE" && role !== "ADMIN") {
    return NextResponse.json({ error: "Accès porte requis" }, { status: 403 });
  }

  const trucks = await prisma.truck.findMany({
    where: {
      status: "ACCES_AUTORISE",
      NOT: { loadingType: { equals: "vrac" } },
      historyLogs: { none: { action: FACTORY_ENTRY_ACTION } },
    },
    include: { client: true },
    orderBy: { gateOpenedAt: "desc" },
  });

  return NextResponse.json(trucks);
}
