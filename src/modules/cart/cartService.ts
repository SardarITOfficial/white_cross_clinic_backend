import AppError from "../../shared/utils/AppError.js";
import {
  assertUuid,
  isDuplicateError,
} from "../../shared/utils/serviceHelpers.js";
import * as cartRepository from "./cartRepository.js";
import { MAX_CART_ITEM_QUANTITY } from "./cartTypes.js";
import type { AddCartItemRequest, CartTarget } from "./cartTypes.js";

type CartRecord = NonNullable<
  Awaited<ReturnType<typeof cartRepository.findActiveCart>>
>;
type CartItemRecord = CartRecord["items"][number];

interface Availability {
  isActive: boolean;
  deletedAt: Date | null;
  category: { isActive: boolean; deletedAt: Date | null } | null;
}

const toCents = (value: { toString(): string }): number =>
  Math.round(Number(value.toString()) * 100);

const fromCents = (cents: number): number => cents / 100;

const isAvailable = (source: Availability): boolean =>
  source.isActive &&
  source.deletedAt === null &&
  (source.category === null ||
    (source.category.isActive && source.category.deletedAt === null));

const toItemView = (item: CartItemRecord) => {
  const test = item.medicalTest;
  const pkg = item.package;
  const source = test ?? pkg;
  const base = test
    ? { itemType: "test" as const, code: test.testCode }
    : pkg
      ? { itemType: "package" as const, code: pkg.packageCode }
      : null;
  if (!source || !base) return null;

  const unitCents = toCents(source.price);
  return {
    id: item.id,
    itemType: base.itemType,
    itemId: source.id,
    name: source.name,
    slug: source.slug,
    code: base.code,
    image: source.image,
    unitPrice: fromCents(unitCents),
    compareAtPrice:
      source.compareAtPrice === null
        ? null
        : fromCents(toCents(source.compareAtPrice)),
    quantity: item.quantity,
    lineTotal: fromCents(unitCents * item.quantity),
    isAvailable: isAvailable(source),
  };
};

type CartItemView = NonNullable<ReturnType<typeof toItemView>>;

const toItemViews = (cart: CartRecord | null): CartItemView[] =>
  (cart?.items ?? [])
    .map(toItemView)
    .filter((view): view is CartItemView => view !== null);

const summarize = (items: CartItemView[]) => {
  let subtotalCents = 0;
  let itemCount = 0;
  let hasUnavailableItems = false;

  for (const item of items) {
    if (!item.isAvailable) {
      hasUnavailableItems = true;
      continue;
    }
    subtotalCents += Math.round(item.unitPrice * 100) * item.quantity;
    itemCount += item.quantity;
  }

  return {
    lineCount: items.length,
    itemCount,
    subtotal: fromCents(subtotalCents),
    total: fromCents(subtotalCents),
    hasUnavailableItems,
  };
};

const toTarget = (data: AddCartItemRequest): CartTarget =>
  data.medicalTestId
    ? { medicalTestId: data.medicalTestId }
    : { packageId: data.packageId as string };

const assertTargetAvailable = async (target: CartTarget): Promise<void> => {
  if ("medicalTestId" in target) {
    if (!(await cartRepository.isTestAvailable(target.medicalTestId))) {
      throw new AppError("Medical test not found", 404);
    }
    return;
  }
  if (!(await cartRepository.isPackageAvailable(target.packageId))) {
    throw new AppError("Package not found", 404);
  }
};

const getOrCreateActiveCartId = async (patientId: string): Promise<string> => {
  const existing = await cartRepository.findActiveCartId(patientId);
  if (existing) return existing.id;

  try {
    return (await cartRepository.createCart(patientId)).id;
  } catch (error) {
    if (isDuplicateError(error)) {
      const again = await cartRepository.findActiveCartId(patientId);
      if (again) return again.id;
    }
    throw error;
  }
};

const addQuantity = async (
  cartId: string,
  target: CartTarget,
  quantity: number,
  canRetry = true,
): Promise<void> => {
  const existing = await cartRepository.findItemByTarget(cartId, target);

  if (existing) {
    const updated = await cartRepository.incrementItemQuantity(
      existing.id,
      quantity,
      MAX_CART_ITEM_QUANTITY,
    );
    if (!updated) {
      throw new AppError(
        `A cart item cannot exceed ${MAX_CART_ITEM_QUANTITY} units`,
        400,
      );
    }
    return;
  }

  try {
    await cartRepository.createItem(cartId, target, quantity);
  } catch (error) {
    if (canRetry && isDuplicateError(error)) {
      return addQuantity(cartId, target, quantity, false);
    }
    throw error;
  }
};

const getOwnItemOrThrow = async (patientId: string, id: string) => {
  assertUuid(id);
  const cart = await cartRepository.findActiveCartId(patientId);
  const item = cart ? await cartRepository.findItem(cart.id, id) : null;
  if (!item) {
    throw new AppError("Cart item not found", 404);
  }
  return item;
};

export const getCart = async (patientId: string) => {
  const cart = await cartRepository.findActiveCart(patientId);
  const items = toItemViews(cart);
  return { id: cart?.id ?? null, items, ...summarize(items) };
};

export const getCartSummary = async (patientId: string) => {
  const cart = await cartRepository.findActiveCart(patientId);
  return summarize(toItemViews(cart));
};

export const addItem = async (patientId: string, data: AddCartItemRequest) => {
  const target = toTarget(data);
  await assertTargetAvailable(target);

  const cartId = await getOrCreateActiveCartId(patientId);
  await addQuantity(cartId, target, data.quantity ?? 1);
  return getCart(patientId);
};

export const updateItemQuantity = async (
  patientId: string,
  id: string,
  quantity: number,
) => {
  const item = await getOwnItemOrThrow(patientId, id);
  await cartRepository.setItemQuantity(item.id, quantity);
  return getCart(patientId);
};

export const removeItem = async (patientId: string, id: string) => {
  const item = await getOwnItemOrThrow(patientId, id);
  await cartRepository.deleteItem(item.id);
};

export const clearCart = async (patientId: string) => {
  const cart = await cartRepository.findActiveCartId(patientId);
  if (cart) {
    await cartRepository.clearItems(cart.id);
  }
};