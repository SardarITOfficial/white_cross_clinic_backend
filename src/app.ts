import express, { Application, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import httpLogger from "./shared/logger/httpLogger.js";
import errorHandler from "./shared/errors/errorHandler.js";
import swaggerUi from "swagger-ui-express";
import authRoutes from "./modules/auth/authRoutes.js";
import patientRoutes from "./modules/patient/patientRoutes.js";
import swaggerSpec from "./config/swagger.js";
import staffRoutes from "./modules/staff/staffRoutes.js";
import doctorRoutes from "./modules/doctor/doctorRoutes.js";
import categoryRoutes from "./modules/category/categoryRoutes.js";
import medicalTestRoutes from "./modules/medicalTest/medicalTestRoutes.js";
import packageRoutes from "./modules/package/packageRoutes.js";
import cartRoutes from "./modules/cart/cartRoutes.js";
import bookingRoutes from "./modules/booking/bookingRoutes.js";
import paymentRoutes from "./modules/payment/paymentRoutes.js";
import conversationRoutes from "./modules/conversation/conversationRoutes.js";
import notificationRoutes from "./modules/notification/notificationRoutes.js";
import couponRoutes from "./modules/coupon/couponRoutes.js";
import { stripeWebhook } from "./modules/payment/paymentController.js";
import orderRoutes from "./modules/order/orderRoutes.js";
import appointmentRoutes from "./modules/appointment/appointmentRoutes.js";
import scheduleRoutes from "./modules/schedule/scheduleRoutes.js";
import doctorPatientRoutes from "./modules/doctorPatient/doctorPatientRoutes.js";
const app: Application = express();
app.use(httpLogger);
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
  }),
);
const swaggerCustomCss = `
  body {
    background-color: #0000;
  }
  .swagger-ui {
    filter: invert(88%) hue-rotate(180deg);
  }
  .swagger-ui .microlight {
    filter: invert(100%) hue-rotate(180deg);
  }
  .swagger-ui .topbar {
    display: none;
  }
  .swagger-ui .btn.authorize {
    border-color: #6366f1;
    color: #6366f1;
  }
  .swagger-ui .btn.authorize svg {
    fill: #6366f1;
  }
  .swagger-ui .opblock-tag {
    border-bottom: 1px solid #6366f1;
  }
  .swagger-ui .opblock.opblock-post {
    border-color: #6366f1;
    background: #000000;
  }
  .swagger-ui .opblock.opblock-post .opblock-summary-method {
    background-color: #6366f1;
  }
  .swagger-ui .opblock.opblock-get .opblock-summary-method {
    background-color: #6366f1;
    filter: brightness(1.3);
  }
  .swagger-ui .scheme-container {
    background-color: #000000;
    box-shadow: none;
  }
`;
// app.use(xss());
app.use(
  cors({
    origin: ["http://localhost:3000", "http://192.168.0.105:3000"],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// Stripe needs the raw body, so this must stay above express.json()
app.post(
  "/api/v1/payments/webhook/stripe",
  express.raw({ type: "application/json" }),
  stripeWebhook,
);

app.use(express.json({ limit: "10kb" }));
app.use(helmet());
app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customCss: swaggerCustomCss,
    customSiteTitle: "Express API Docs",
  }),
);
app.use(httpLogger);
app.get("/api-docs", (req, res) => {
  res.redirect("/api-docs/");
});
app.get("/", (req: Request, res: Response) => {
  res.send("right think");
});

app.use("/api/auth", authRoutes);
app.use("/api/v1/patients", patientRoutes);
app.use("/api/v1/admin/staff", staffRoutes);
app.use("/api/v1/doctors", doctorRoutes);
app.use("/api/v1/categories", categoryRoutes);
app.use("/api/v1/medical-tests", medicalTestRoutes);
app.use("/api/v1/packages", packageRoutes);
app.use("/api/v1/cart", cartRoutes);
app.use("/api/v1/bookings", bookingRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use("/api/v1/conversations", conversationRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/coupons", couponRoutes);
app.use("/api/v1/appointments", appointmentRoutes);
app.use("/api/v1/schedules", scheduleRoutes);
app.use("/api/v1/doctor/patients", doctorPatientRoutes);
app.use(errorHandler);

export default app;
