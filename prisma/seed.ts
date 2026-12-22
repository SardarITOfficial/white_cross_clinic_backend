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
  nurse: ["patients.read", "messages.read", "messages.send"],
};

const DEFAULT_STAFF = [
  { role: "doctor", firstName: "Default", lastName: "Doctor", email: "doctor@whitecross.test" },
  { role: "nurse", firstName: "Default", lastName: "Nurse", email: "nurse@whitecross.test" },
  { role: "receptionist", firstName: "Default", lastName: "Receptionist", email: "reception@whitecross.test" },
];

async function seedStaff(
  roleName: string,
  firstName: string,
  lastName: string,
  email: string,
  password: string,
) {
  const staff = await prisma.staff.upsert({
    where: { email },
    update: {},
    create: {
      firstName,
      lastName,
      email,
      passwordHash: await bcrypt.hash(password, 10),
    },
  });
  const role = await prisma.role.findUniqueOrThrow({
    where: { name: roleName },
  });
  await prisma.staffRole.upsert({
    where: { staffId_roleId: { staffId: staff.id, roleId: role.id } },
    update: {},
    create: { staffId: staff.id, roleId: role.id },
  });
}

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
  if (email && password) {
    await seedStaff("admin", "System", "Admin", email, password);
  } else {
    console.warn("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set, skipping admin");
  }
// your-default-password
  const defaultPassword = process.env.SEED_DEFAULT_PASSWORD;
  if (!defaultPassword) {
    console.warn("SEED_DEFAULT_PASSWORD not set, skipping default accounts");
    return;
  }

  for (const account of DEFAULT_STAFF) {
    await seedStaff(
      account.role,
      account.firstName,
      account.lastName,
      account.email,
      defaultPassword,
    );
  }

  await prisma.patient.upsert({
    where: { email: "patient@whitecross.test" },
    update: {},
    create: {
      firstName: "Default",
      lastName: "Patient",
      email: "patient@whitecross.test",
      passwordHash: await bcrypt.hash(defaultPassword, 10),
      emailVerifiedAt: new Date(),
    },
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());