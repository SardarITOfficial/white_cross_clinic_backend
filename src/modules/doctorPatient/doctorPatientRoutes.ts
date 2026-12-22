import { Router, type NextFunction, type Request, type Response } from "express";
import * as yup from "yup";
import validate from "../../shared/middleware/validate.js";
import authMiddleware from "../../shared/middleware/authMiddleware.js";
import { requireRole } from "../../shared/middleware/authorize.js";
import sendResponse from "../../shared/utils/response.js";
import * as service from "./doctorPatientService.js";

const updateRecordSchema = yup.object({
  condition: yup.string().trim().max(255).nullable(),
  notes: yup.string().trim().max(2000).nullable(),
});

const router = Router();

router.use(authMiddleware, requireRole("doctor"));

/**
 * @openapi
 * /api/v1/doctor/patients:
 *   get:
 *     tags: [Doctor Patients]
 *     summary: List the logged-in doctor's patients
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200: { description: Patients }
 */
router.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const patients = await service.listPatients(req.user!.id);
    sendResponse(res, 200, true, "Patients fetched successfully", patients);
  } catch (error) {
    next(error);
  }
});

/**
 * @openapi
 * /api/v1/doctor/patients/{id}:
 *   patch:
 *     tags: [Doctor Patients]
 *     summary: Update a patient's condition and notes
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Record saved }
 */
router.patch(
  "/:id",
  validate(updateRecordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const record = await service.updateRecord(req.params.id as string, req.body, {
        staffId: req.user!.id,
        ipAddress: req.ip,
      });
      sendResponse(res, 200, true, "Patient record saved", record);
    } catch (error) {
      next(error);
    }
  },
);

export default router;