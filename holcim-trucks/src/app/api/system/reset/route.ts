import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const role = session.user.role;
  if (role !== "ADMIN") {
    return NextResponse.json({ error: "Only administrators can reset the system" }, { status: 403 });
  }

  try {
    const { confirm } = await req.json();
    if (confirm !== "RESET") {
      return NextResponse.json({ error: "Invalid confirmation code" }, { status: 400 });
    }

    // Log the reset action before deleting anything
    await (prisma as any).systemLog.create({
      data: {
        action: "SYSTEM_RESET",
        details: "All trucks and history logs deleted by administrator",
        userId: session.user.id,
        userName: session.user.name || "Unknown",
      },
    });

    // Delete all history logs first (due to foreign key constraints)
    await (prisma as any).historyLog.deleteMany({});

    // Delete all trucks
    await (prisma as any).truck.deleteMany({});

    return NextResponse.json({
      success: true,
      message: "System reset completed successfully. All trucks and history logs have been deleted.",
    });
  } catch (error) {
    console.error("System reset error:", error);
    return NextResponse.json({ error: "Failed to reset system" }, { status: 500 });
  }
}
