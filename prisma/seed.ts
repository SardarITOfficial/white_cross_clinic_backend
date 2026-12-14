import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma.js";

const PERMISSIONS = [
  "patients.read",
  "patients.update",
  "patients.status",
  "bookings.read",
  "bookings.manage",
  "orders.read",
  "orders.manage",
  "payments.read",
  "payments.manage",
  "messages.read",
  "messages.send",
  "catalogue.manage",
  "staff.manage",
];

const ROLES: Record<string, string[]> = {
  admin: PERMISSIONS,
  receptionist: [
    "patients.read",
    "patients.update",
    "bookings.read",
    "bookings.manage",
    "orders.read",
    "payments.read",
    "messages.read",
    "messages.send",
  ],
  doctor: ["patients.read", "bookings.read", "messages.read", "messages.send"],
};

async function main() {
  for (const name of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  for (const [roleName, permissionNames] of Object.entries(ROLES)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName },
    });

    for (const permissionName of permissionNames) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { name: permissionName },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }

  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set, skipping admin");
    return;
  }

  const admin = await prisma.staff.upsert({
    where: { email },
    update: {},
    create: {
      firstName: "System",
      lastName: "Admin",
      email,
      passwordHash: await bcrypt.hash(password, 10),
    },
  });
  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { name: "admin" },
  });
  await prisma.staffRole.upsert({
    where: { staffId_roleId: { staffId: admin.id, roleId: adminRole.id } },
    update: {},
    create: { staffId: admin.id, roleId: adminRole.id },
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());