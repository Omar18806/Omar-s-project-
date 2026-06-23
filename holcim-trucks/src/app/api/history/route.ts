import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const truckId = searchParams.get("truckId");

  const logs = await prisma.historyLog.findMany({
    where: truckId ? { truckId } : undefined,
    include: { user: true, truck: { include: { client: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  return NextResponse.json(logs);
}

export async function DELETE(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Check if user is admin
  const user = await prisma.user.findUnique({
    where: { email: session.user?.email || "" },
  });

  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    // Delete all history logs
    const result = await prisma.historyLog.deleteMany({});
    
    return NextResponse.json({ 
      message: "All history records deleted successfully",
      deletedCount: result.count 
    });
  } catch (error) {
    console.error("Error deleting history records:", error);
    return NextResponse.json(
      { error: "Failed to delete history records" },
      { status: 500 }
    );
  }
}
