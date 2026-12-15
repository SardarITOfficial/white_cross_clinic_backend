import { db } from "../../config/database/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import { PUBLIC_WHERE as PUBLIC_TEST_WHERE } from "../medicalTest/medicalTestRepository.js";
import { PUBLIC_WHERE as PUBLIC_PACKAGE_WHERE } from "../package/packageRepository.js";
import type { CartTarget } from "./cartTypes.js";

const categoryState = {
  select: { isActive: true, deletedAt: true },
} as const;

const cartSelect = {
  id: true,
  items: {
    select: {
      id: true,
      quantity: true,
      medicalTest: {
        select: {
          id: true,
          name: true,
          slug: true,
          testCode: true,
          price: true,
          compareAtPrice: true,
          image: true,
          isActive: true,
          deletedAt: true,
          category: categoryState,
        },
      },
      package: {
        select: {
          id: true,
          name: true,
          slug: true,
          packageCode: true,
          price: true,
          compareAtPrice: true,
          image: true,
          isActive: true,
          deletedAt: true,
          category: categoryState,
        },
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.CartSelect;

const targetWhere = (cartId: string, target: CartTarget) =>
  "medicalTestId" in target
    ? { cartId, medicalTestId: target.medicalTestId }
    : { cartId, packageId: target.packageId };

export const findActiveCart = (patientId: string) =>
  db.cart.findFirst({
    where: { patientId, status: "active" },
    select: cartSelect,
  });

export const findActiveCartId = (patientId: string) =>
  db.cart.findFirst({
    where: { patientId, status: "active" },
    select: { id: true },
  });

export const createCart = (patientId: string) =>
  db.cart.create({ data: { patientId }, select: { id: true } });

export const isTestAvailable = async (id: string): Promise<boolean> =>
  (await db.medicalTest.count({ where: { id, ...PUBLIC_TEST_WHERE } })) > 0;

export const isPackageAvailable = async (id: string): Promise<boolean> =>
  (await db.package.count({ where: { id, ...PUBLIC_PACKAGE_WHERE } })) > 0;

export const findItemByTarget = (cartId: string, target: CartTarget) =>
  db.cartItem.findFirst({
    where: targetWhere(cartId, target),
    select: { id: true },
  });

export const findItem = (cartId: string, id: string) =>
  db.cartItem.findFirst({
    where: { id, cartId },
    select: { id: true },
  });

export const createItem = (
  cartId: string,
  target: CartTarget,
  quantity: number,
) =>
  db.cartItem.create({
    data: {
      cartId,
      quantity,
      medicalTestId: "medicalTestId" in target ? target.medicalTestId : null,
      packageId: "packageId" in target ? target.packageId : null,
    },
    select: { id: true },
  });

/** Atomically adds to the quantity; returns false when it would exceed max. */
export const incrementItemQuantity = async (
  id: string,
  amount: number,
  max: number,
): Promise<boolean> => {
  const result = await db.cartItem.updateMany({
    where: { id, quantity: { lte: max - amount } },
    data: { quantity: { increment: amount } },
  });
  return result.count > 0;
};

export const setItemQuantity = (id: string, quantity: number) =>
  db.cartItem.update({
    where: { id },
    data: { quantity },
    select: { id: true },
  });

export const deleteItem = (id: string) =>
  db.cartItem.delete({ where: { id }, select: { id: true } });

export const clearItems = (cartId: string) =>
  db.cartItem.deleteMany({ where: { cartId } });