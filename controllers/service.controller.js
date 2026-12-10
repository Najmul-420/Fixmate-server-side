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
    const { page, limit, search, q, category, serviceMode, serviceArea, sort } =
      req.query;
    const searchTerm =
      typeof search === "string" && search.trim()
        ? search
        : typeof q === "string" && q.trim()
          ? q
          : undefined;

    const safeLimit = Math.min(Math.max(Number(limit) || 12, 1), 24);

    const result = await searchServices({
      page: Math.max(Number(page) || 1, 1),
      limit: safeLimit,
      search: searchTerm,
      category: typeof category === "string" ? category : undefined,
      serviceMode: typeof serviceMode === "string" ? serviceMode : undefined,
      serviceArea: typeof serviceArea === "string" ? serviceArea : undefined,
      sort: typeof sort === "string" ? sort : undefined,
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

    let technician = null;

    if (service.technicianEmail) {
      technician = await getDatabase()
        .collection("user")
        .findOne(
          { email: service.technicianEmail },
          { projection: { name: 1, image: 1, area: 1, bio: 1 } },
        );
    }

    return res.status(200).json({
      data: toServiceRecord({
        ...service,
        technicianName: service.technicianName || technician?.name || "",
        technicianArea: technician?.area ?? "",
        technicianBio: technician?.bio ?? "",
        technicianImage: technician?.image ?? null,
      }),
    });
  } catch (error) {
    console.error(`Failed to load service "${req.params.id}".`, error);
    return res.status(500).json({ error: "Service details are temporarily unavailable." });
  }
}

// GET /api/technician/services — full list (including pending/rejected) for
// the signed-in technician.
export async function listTechnicianServices(req, res) {
  try {
    const records = await getDatabase()
      .collection("services")
      .find({ technicianEmail: req.authUser.email })
      .sort({ createdAt: -1, _id: -1 })
      .limit(200)
      .toArray();

    return res.status(200).json({
      data: records.map(toServiceRecord),
      total: records.length,
    });
  } catch (error) {
    console.error("Failed to list technician services.", error);
    return sendError(res, "Your services could not be loaded.", 500);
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
  const basePrice = Number(body.basePrice ?? body.price);
  const estimatedDuration = (
    body.estimatedDuration ||
    body.duration ||
    ""
  ).trim();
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
    ...(body.category && { category: body.category.trim() }),
    ...(body.description !== undefined && { description: body.description.trim() }),
    ...(body.basePrice !== undefined && { basePrice: Number(body.basePrice) }),
    ...(body.price !== undefined &&
      body.basePrice === undefined && { basePrice: Number(body.price) }),
    ...(body.estimatedDuration && { estimatedDuration: body.estimatedDuration.trim() }),
    ...(body.duration &&
      !body.estimatedDuration && { estimatedDuration: body.duration.trim() }),
    ...(body.serviceMode && { serviceMode: body.serviceMode.trim() }),
    ...(body.serviceArea !== undefined && { serviceArea: body.serviceArea.trim() }),
    ...(body.image && { image: body.image.trim() }),
    approvalStatus: "pending", // Reset approval on edit
    updatedAt: new Date(),
  };

  if (
    (body.basePrice !== undefined || body.price !== undefined) &&
    (!Number.isFinite(updateData.basePrice) || updateData.basePrice <= 0)
  ) {
    return sendError(res, "Price must be a positive number.", 400);
  }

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
      .updateOne(
        { $or: lookup, technicianEmail: req.authUser.email },
        { $set: updateData },
      );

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

// PATCH /api/technician/services/:id/availability — turn a listing on/off.
export async function setTechnicianServiceAvailability(req, res) {
  const id = req.params.id;
  const isAvailable = req.body?.isAvailable;

  if (typeof isAvailable !== "boolean") {
    return sendError(res, "isAvailable must be a boolean.", 400);
  }

  try {
    const lookup = [{ id }];
    if (ObjectId.isValid(id)) {
      lookup.push({ _id: new ObjectId(id) });
    }

    const result = await getDatabase()
      .collection("services")
      .updateOne(
        { $or: lookup, technicianEmail: req.authUser.email },
        { $set: { isAvailable, updatedAt: new Date() } },
      );

    if (result.matchedCount === 0) {
      return sendError(res, "Service not found or you are not the owner.", 404);
    }

    return res.status(200).json({ data: { id, isAvailable } });
  } catch (error) {
    console.error(`Failed to toggle availability for service "${id}".`, error);
    return sendError(res, "Availability could not be updated.", 500);
  }
}