import "dotenv/config";


import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({
  adapter,
});

async function main() {
  console.log("🌱 Seeding FlexiWalls roles...");

  await prisma.role.upsert({
    where: { name: "ADMIN" },
    update: {
      description: "System Administrator",
    },
    create: {
      name: "ADMIN",
      description: "System Administrator",
    },
  });

  await prisma.role.upsert({
    where: { name: "USER" },
    update: {
      description: "Application User",
    },
    create: {
      name: "USER",
      description: "Application User",
    },
  });

  console.log("FlexiWalls roles are ready.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });