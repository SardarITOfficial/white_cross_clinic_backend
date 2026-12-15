import { Router } from "express";
import * as cartController from "./cartController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requirePatient } from "../../shared/middleware/authorize.js";
import { addCartItemSchema, updateCartItemSchema } from "./cartValidators.js";

const router = Router();

router.use(authMiddleware);
router.use(requirePatient);

/**
 * @openapi
 * /api/v1/cart:
 *   get:
 *     tags: [Cart]
 *     summary: Get the current cart (patient only)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Cart with items and totals (empty cart when none exists) }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.get("/", cartController.getCart);

/**
 * @openapi
 * /api/v1/cart/summary:
 *   get:
 *     tags: [Cart]
 *     summary: Get cart totals (patient only)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Line count, item count, subtotal and total }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.get("/summary", cartController.getCartSummary);

/**
 * @openapi
 * /api/v1/cart/items:
 *   post:
 *     tags: [Cart]
 *     summary: Add a medical test or package to the cart (patient only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/AddCartItemRequest' }
 *     responses:
 *       201: { description: Item added and updated cart returned }
 *       400: { description: Validation error or quantity limit exceeded }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 *       404: { description: Medical test or package not found or unavailable }
 */
router.post("/items", validate(addCartItemSchema), cartController.addItem);

/**
 * @openapi
 * /api/v1/cart/items/{id}:
 *   patch:
 *     tags: [Cart]
 *     summary: Update a cart item quantity (patient only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateCartItemRequest' }
 *     responses:
 *       200: { description: Quantity updated and cart returned }
 *       400: { description: Validation error or invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 *       404: { description: Cart item not found }
 */
router.patch(
  "/items/:id",
  validate(updateCartItemSchema),
  cartController.updateItem,
);

/**
 * @openapi
 * /api/v1/cart/items/{id}:
 *   delete:
 *     tags: [Cart]
 *     summary: Remove a cart item (patient only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Cart item removed }
 *       400: { description: Invalid id }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 *       404: { description: Cart item not found }
 */
router.delete("/items/:id", cartController.removeItem);

/**
 * @openapi
 * /api/v1/cart/clear:
 *   delete:
 *     tags: [Cart]
 *     summary: Remove every item from the cart (patient only)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Cart cleared (also returned when the cart is already empty) }
 *       401: { description: Unauthenticated }
 *       403: { description: Not a patient }
 */
router.delete("/clear", cartController.clearCart);

export default router;