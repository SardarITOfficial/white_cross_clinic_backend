export const ORDER_STATUSES = [
  "pending",
  "processing",
  "completed",
  "cancelled",
] as const;

export type OrderStatusValue = (typeof ORDER_STATUSES)[number];

export type BillingAddress = {
  line1: string;
  line2?: string | undefined;
  city: string;
  postalCode?: string | undefined;
  country: string;
};

export interface CheckoutRequest {
  notes?: string | undefined;
  billingAddress?: BillingAddress | undefined;
}

export interface CheckoutLine {
  quantity: number;
  isAvailable: boolean;
  medicalTest: {
    id: string;
    name: string;
    testCode: string;
    price: { toString(): string };
  } | null;
  package: {
    id: string;
    name: string;
    packageCode: string;
    price: { toString(): string };
  } | null;
}

export interface NewOrderItem {
  medicalTestId: string | null;
  packageId: string | null;
  itemName: string;
  itemCode: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface NewOrderData extends CheckoutRequest {
  orderNumber: string;
  subtotal: number;
  totalAmount: number;
  items: NewOrderItem[];
}

export interface OrderListQuery {
  page: number;
  limit: number;
  status?: string | undefined;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}

export interface OrderStatisticsQuery {
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
}
