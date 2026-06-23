import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PREDEFINED_CLIENTS } from "@/lib/predefinedClients";

async function ensurePredefinedClientsSeeded() {
  for (const name of PREDEFINED_CLIENTS) {
    const found = await prisma.client.findFirst({ where: { name } });
    if (!found) await prisma.client.create({ data: { name } });
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await ensurePredefinedClientsSeeded();

  const clients = await prisma.client.findMany({ orderBy: { name: "asc" } });

  return NextResponse.json(
    clients.map((c) => ({ id: c.id, name: c.name })),
    {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-cache",
      },
    }
  );
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { name } = await req.json();
  const trimmedName = typeof name === "string" ? name.trim() : "";
  if (!trimmedName) {
    return NextResponse.json({ error: "Invalid client name" }, { status: 400 });
  }

  await ensurePredefinedClientsSeeded();

  const existingIndex = PREDEFINED_CLIENTS.findIndex(
    (clientName) => clientName.toLowerCase() === trimmedName.toLowerCase()
  );
  if (existingIndex !== -1) {
    const canonical = PREDEFINED_CLIENTS[existingIndex];
    let row = await prisma.client.findFirst({ where: { name: canonical } });
    if (!row) row = await prisma.client.create({ data: { name: canonical } });
    return NextResponse.json({ id: row.id, name: row.name }, { status: 200 });
  }

  let row = await prisma.client.findFirst({ where: { name: trimmedName } });
  if (!row) row = await prisma.client.create({ data: { name: trimmedName } });
  return NextResponse.json({ id: row.id, name: row.name }, { status: 201 });
}
