export const MAX_CART_ITEM_QUANTITY = 10;

export interface AddCartItemRequest {
  medicalTestId?: string | undefined;
  packageId?: string | undefined;
  quantity?: number | undefined;
}

export interface UpdateCartItemRequest {
  quantity: number;
}

export type CartTarget = { medicalTestId: string } | { packageId: string };