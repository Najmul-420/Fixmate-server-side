import { ObjectId } from "mongodb";
import { getDatabase } from "../config/db.js";
import { searchServices, toServiceRecord, findBookableService, validateServiceInput } from "../models/service.model.js";
import { sendError } from "../utils/response.js";

export const serviceCategories = [
  "Smartphone",
  "Laptop & PC",
  "AC",
  "Refrigerator",
  "TV",
  "Washing Machine",
  "Electrical",
];

export const serviceModes = ["Home Visit", "Shop Drop-off"];

// GET /api/services — server-side search, filter, sort, pagination
export async function listPublicServices(req, res) {
  try {
    const {
      page: pageParam = req.query.page,
      limit: limitParam = req.query.limit,
      search: searchParam = undefined,
      category: categoryParam = undefined,
      serviceMode: serviceModeParam = undefined,
      sort: sortParam = undefined,
    } = req.query;

    const result = await searchServices({
      page: Number(page),
      limit: Number(limit),
      search: searchParam = undefined,
      category: categoryParam = undefined,
      serviceMode: serviceModeParam = undefined,
      sort: sortParam = undefined,
    });

    return res.status(200).json({
      data: result.services,
      pagination: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      },
    });
  } catch (error) {
    console.error("Failed to query services:", error);
    return res.status(500).json({ error: "Services are temporarily unavailable." });
  }
}

// GET /api/services/:id — public detail endpoint
export async function getPublicServiceById(req, res) {
  try {
    const service = await findBookableService(req.params.id);
    if (!service) return sendError(res, "Service not found or not available.", 404);

    return res.status(200).json({ data: toServiceRecord(service) });
  } catch (error) {
    console.error(`Failed to load service "${req.params.id}".`, error);
    return res.status(500).json({ error: "Service details are temporarily unavailable." });
  }
}

// POST /api/technician/services — technician creates a new service
export async function createTechnicianService(req, res) {
  const validation = validateServiceInput(req.body);
  if (!validation.isValid) {
    return sendError(res, validation.errors.join(". "), 400);
  }

  const body = req.body;
  const title = (body.title || "").trim();
  const category = (body.category || "").trim();
  const description = (body.description || "").trim();
  const basePrice = Number(body.basePrice);
  const estimatedDuration = (body.estimatedDuration || "").trim();
  const serviceMode = (body.serviceMode || "Home Visit").trim();
  const serviceArea = (body.serviceArea || "").trim();
  const image = (body.image || "").trim();

  try {
    const id = new ObjectId().toHexString();
    const now = new Date();

    await getDatabase().collection("services").insertOne({
      id,
      title,
      category,
      description,
      basePrice,
      estimatedDuration,
      serviceMode,
      serviceArea,
      technicianName: req.authUser.name || "",
      technicianEmail: req.authUser.email || "",
      approvalStatus: "pending",
      isAvailable: true,
      image,
      createdAt: now,
      updatedAt: now,
    });

    return res.status(201).json({ data: { id, status: "pending" } });
  } catch (error) {
    console.error("Failed to create technician service.", error);
    return sendError(res, "Service submission is temporarily unavailable.", 500);
  }
}

// PATCH /api/services/:id — technician edits an existing service
export async function updateTechnicianService(req, res) {
  const body = req.body;
  const id = req.params.id;

  // Reset approvalStatus to pending when technician edits their service
  const updateData = {
    ...(body.title && { title: body.title.trim() }),
    ...(body.description !== undefined && { description: body.description.trim() }),
    ...(body.basePrice !== undefined && { basePrice: Number(body.basePrice) }),
    ...(body.estimatedDuration && { estimatedDuration: body.estimatedDuration.trim() }),
    ...(body.serviceMode && { serviceMode: body.serviceMode.trim() }),
    ...(body.serviceArea !== undefined && { serviceArea: body.serviceArea.trim() }),
    ...(body.image && { image: body.image.trim() }),
    approvalStatus: "pending", // Reset approval on edit
    updatedAt: new Date(),
  };

  try {
    const lookup = [{ id }];
    if (ObjectId.isValid(id)) {
      lookup.push({ _id: new ObjectId(id) });
    }

    // Only allow the technician who created the service to edit it
    const service = await getDatabase()
      .collection("services")
      .findOne({ $or: lookup, technicianEmail: req.authUser.email });

    if (!service) {
      return sendError(res, "Service not found or you are not the owner.", 404);
    }

    const result = await getDatabase()
      .collection("services")
      .updateOne({ $or: lookup }, { $set: updateData });

    if (result.matchedCount === 0) {
      return sendError(res, "Service not found or could not be updated.", 404);
    }

    const updatedService = await getDatabase()
      .collection("services")
      .findOne({ $or: lookup });

    return res.status(200).json({ data: toServiceRecord(updatedService) });
  } catch (error) {
    console.error(`Failed to update service "${id}".`, error);
    return sendError(res, "Service update is temporarily unavailable.", 500);
  }
}

// DELETE /api/technician/services/:id — technician deletes their service
export async function deleteTechnicianService(req, res) {
  const id = req.params.id;

  try {
    const lookup = [{ id }];
    if (ObjectId.isValid(id)) {
      lookup.push({ _id: new ObjectId(id) });
    }

    // Only allow the technician who created the service to delete it
    const service = await getDatabase()
      .collection("services")
      .findOne({ $or: lookup, technicianEmail: req.authUser.email });

    if (!service) {
      return sendError(res, "Service not found or you are not the owner.", 404);
    }

    // Check for active bookings
    const { hasActiveBookingsForService } = await import("../models/booking.model.js");
    const hasActive = await hasActiveBookingsForService(service.id || String(service._id));

    if (hasActive) {
      return sendError(res, "This service has active bookings and cannot be deleted.", 409);
    }

    const result = await getDatabase()
      .collection("services")
      .deleteOne({ _id: service._id });

    if (result.deletedCount === 0) {
      return sendError(res, "Service not found.", 404);
    }

    return res.status(200).json({ data: { id: service.id, deleted: true } });
  } catch (error) {
    console.error(`Failed to delete service "${id}".`, error);
    return sendError(res, "The service could not be deleted.", 500);
  }
}