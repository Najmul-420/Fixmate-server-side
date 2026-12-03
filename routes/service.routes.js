import { Router } from "express";
import {
  createTechnicianService,
  deleteTechnicianService,
  getPublicServiceById,
  listPublicServices,
  listTechnicianServices,
  setTechnicianServiceAvailability,
  updateTechnicianService,
} from "../controllers/service.controller.js";
import {
  requireSameOrigin,
  verifyTechnician,
} from "../middleware/auth.middleware.js";

const router = Router();

// Public catalogue.
router.get("/api/services", listPublicServices);
router.get("/api/services/:id", getPublicServiceById);

// Technician service management.
router.get(
  "/api/technician/services",
  verifyTechnician(),
  listTechnicianServices,
);

router.post(
  "/api/services",
  requireSameOrigin,
  verifyTechnician(),
  createTechnicianService,
);

router.post(
  "/api/technician/services",
  requireSameOrigin,
  verifyTechnician(),
  createTechnicianService,
);

router.patch(
  "/api/services/:id",
  requireSameOrigin,
  verifyTechnician(),
  updateTechnicianService,
);

router.patch(
  "/api/technician/services/:id/availability",
  requireSameOrigin,
  verifyTechnician(),
  setTechnicianServiceAvailability,
);

router.delete(
  "/api/services/:id",
  requireSameOrigin,
  verifyTechnician(),
  deleteTechnicianService,
);

router.delete(
  "/api/technician/services/:id",
  requireSameOrigin,
  verifyTechnician(),
  deleteTechnicianService,
);

export default router;
