import { Router } from "express";
import {
  listAdminUsers,
  updateAccountRole,
  listAdminBookings,
  listAdminPayments,
} from "../controllers/admin.controller.js";
import {
  verifyToken,
  verifyAdmin,
} from "../middleware/auth.middleware.js";

const router = Router();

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

export default router;