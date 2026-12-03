import { Router } from "express";
import {
  getAdminStats,
  listAdminServices,
  listAdminUsers,
  updateAccountRole,
  updateServiceApproval,
  listAdminBookings,
  listAdminPayments,
} from "../controllers/admin.controller.js";
import {
  verifyToken,
  verifyAdmin,
} from "../middleware/auth.middleware.js";

const router = Router();

// Admin: dashboard statistics.
router.get(
  "/api/admin/stats",
  verifyToken(),
  verifyAdmin(),
  getAdminStats,
);

// Admin: list every service with optional approval filter.
router.get(
  "/api/admin/services",
  verifyToken(),
  verifyAdmin(),
  listAdminServices,
);

// Admin: approve/reject a service.
router.patch(
  "/api/admin/services/:id/approval",
  verifyToken(),
  verifyAdmin(),
  updateServiceApproval,
);

// Backward-compatible alias used by older clients.
router.patch(
  "/api/admin/services/:id",
  verifyToken(),
  verifyAdmin(),
  updateServiceApproval,
);

// Admin: view all user accounts.
router.get(
  "/api/admin/users",
  verifyToken(),
  verifyAdmin(),
  listAdminUsers,
);

// Admin: update user role.
router.patch(
  "/api/admin/users/:id/role",
  verifyToken(),
  verifyAdmin(),
  updateAccountRole,
);

// Alias used by the existing account manager UI.
router.patch(
  "/api/admin/accounts/:id/role",
  verifyToken(),
  verifyAdmin(),
  updateAccountRole,
);

// Admin: view all bookings.
router.get(
  "/api/admin/bookings",
  verifyToken(),
  verifyAdmin(),
  listAdminBookings,
);

// Admin: view all transactions/payments.
router.get(
  "/api/admin/payments",
  verifyToken(),
  verifyAdmin(),
  listAdminPayments,
);

// Alias used by the transactions dashboard.
router.get(
  "/api/admin/transactions",
  verifyToken(),
  verifyAdmin(),
  listAdminPayments,
);

export default router;