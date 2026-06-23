import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const password = await bcrypt.hash("password123", 10);

  const users = [
    { email: "porte@holcim.com", name: "Agent Porte", password, role: UserRole.AGENT_PORTE },
    { email: "logistique@holcim.com", name: "Agent Logistique", password, role: UserRole.AGENT_LOGISTIQUE },
    { email: "expedition@holcim.com", name: "Agent Expedition", password, role: UserRole.AGENT_EXPEDITION },
    { email: "admin@holcim.com", name: "Administrateur", password, role: UserRole.ADMIN },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {},
      create: user,
    });
  }

  
  console.log("Seed completed successfully");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
