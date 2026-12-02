import { Router } from "express";
import {
  createBooking,
  getBookingById,
  listMyBookings,
  listAssignedBookings,
  listAllBookings,
  updateBookingStatus,
} from "../controllers/booking.controller.js";
import {
  verifyToken,
  verifyCustomer,
  verifyTechnician,
  verifyAdmin,
  verifyResourceOwner,
  preventTechnicianBooking,
} from "../middleware/auth.middleware.js";

const router = Router();

// POST /api/bookings -> verifyToken, verifyCustomer, preventTechnicianBooking
router.post(
  "/api/bookings",
  verifyToken(),
  verifyCustomer(),
  preventTechnicianBooking(),
  createBooking,
);

// GET /api/bookings/my -> verifyToken, verifyCustomer
router.get(
  "/api/bookings/my",
  verifyToken(),
  verifyCustomer(),
  listMyBookings,
);

// GET /api/bookings/technician -> verifyToken, verifyTechnician
router.get(
  "/api/bookings/technician",
  verifyToken(),
  verifyTechnician(),
  listAssignedBookings,
);

// GET /api/bookings -> verifyToken, verifyAdmin
router.get(
  "/api/bookings",
  verifyToken(),
  verifyAdmin(),
  listAllBookings,
);

// GET /api/bookings/:id -> verifyResourceOwner (participant or admin)
router.get(
  "/api/bookings/:id",
  verifyResourceOwner(),
  getBookingById,
);

// PATCH /api/bookings/:id/status -> verifyToken, verifyCustomer for cancel,
// verifyTechnician for accept/in-progress/completed
router.patch(
  "/api/bookings/:id/status",
  verifyToken(),
  verifyResourceOwner(),
  updateBookingStatus,
);

export default router;