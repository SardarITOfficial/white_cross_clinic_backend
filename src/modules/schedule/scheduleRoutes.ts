import { Router } from "express";
import * as scheduleController from "./scheduleController.js";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import { saveScheduleSchema } from "./scheduleValidators.js";

const router = Router();

router.use(authMiddleware, requireRole("doctor"));

/**
 * @openapi
 * /api/v1/schedules/me:
 *   get:
 *     tags: [Schedules]
 *     summary: Get the logged-in doctor's weekly schedule
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Weekly schedule }
 *   put:
 *     tags: [Schedules]
 *     summary: Replace the logged-in doctor's weekly schedule
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Saved schedule }
 */
router.get("/me", scheduleController.getMySchedule);
router.put("/me", validate(saveScheduleSchema), scheduleController.saveMySchedule);

export default router;