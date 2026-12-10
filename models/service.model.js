import { ObjectId } from "mongodb";
import { getDatabase } from "../config/db.js";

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

export function toServiceRecord(record) {
  const approvalStatus = record.approvalStatus || "pending";
  const isAvailable = record.isAvailable ?? true;
  const basePrice = Number(record.basePrice) || 0;
  const estimatedDuration = record.estimatedDuration || "1-2 hours";
  const createdAt = record.createdAt || record.publishedAt || null;
  const description = record.description || "";

  return {
    id:
      record.id ||
      (record._id && typeof record._id.toHexString === "function"
        ? record._id.toHexString()
        : String(record._id ?? "")),
    title: record.title || "Untitled Service",
    category: record.category || "General",
    description,
    shortDescription:
      record.shortDescription || description.slice(0, 160),
    basePrice,
    estimatedDuration,
    serviceMode: record.serviceMode || "Home Visit",
    serviceArea: record.serviceArea || "",
    technicianName: record.technicianName || "",
    technicianEmail: record.technicianEmail || "",
    approvalStatus,
    isAvailable,
    image: record.image || "",
    createdAt,
    // Public API aliases used by the existing Next.js components.
    price: basePrice,
    duration: estimatedDuration,
    status: approvalStatus,
    available: isAvailable,
    publishedAt: createdAt,
    ...(record.shortDescription && {
      shortDescription: record.shortDescription,
    }),
    ...(record.technicianArea !== undefined && {
      technicianArea: record.technicianArea,
    }),
    ...(record.technicianBio !== undefined && {
      technicianBio: record.technicianBio,
    }),
    ...(record.technicianImage !== undefined && {
      technicianImage: record.technicianImage,
    }),
  };
}

// Escape user-supplied text before it is used inside a regular expression.
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Search & filter helpers
export async function searchServices({
  page = 1,
  limit = 10,
  search,
  category,
  serviceMode,
  serviceArea,
  sort = "newest",
} = {}) {
  const skip = (page - 1) * limit;
  const match = {
    approvalStatus: "approved",
    isAvailable: true,
  };

  if (search) {
    const pattern = escapeRegex(search);
    match.$or = [
      { title: { $regex: pattern, $options: "i" } },
      { category: { $regex: pattern, $options: "i" } },
      { description: { $regex: pattern, $options: "i" } },
      { serviceArea: { $regex: pattern, $options: "i" } },
    ];
  }

  // Category and area are controlled values, so match them exactly instead of
  // substring-matching ("AC" must not also match "Washing Machine").
  if (category && category !== "All") {
    match.category = {
      $regex: `^${escapeRegex(category)}$`,
      $options: "i",
    };
  }

  if (serviceMode && serviceMode !== "All") {
    match.serviceMode = serviceMode;
  }

  if (serviceArea && serviceArea !== "All") {
    match.serviceArea = {
      $regex: `^${escapeRegex(serviceArea)}$`,
      $options: "i",
    };
  }

  let sortOption = { createdAt: -1 };
  if (sort === "price-asc") {
    sortOption = { basePrice: 1 };
  } else if (sort === "price-desc") {
    sortOption = { basePrice: -1 };
  } else if (sort === "newest") {
    sortOption = { createdAt: -1 };
  } else if (sort === "oldest") {
    sortOption = { createdAt: 1 };
  }

  const [services, total] = await Promise.all([
    getDatabase()
      .collection("services")
      .find(match)
      .sort(sortOption)
      .skip(skip)
      .limit(limit)
      .toArray(),
    getDatabase().collection("services").countDocuments(match),
  ]);

  return {
    services: services.map(toServiceRecord),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

// Find a single bookable service (approved + available)
export async function findBookableService(serviceId) {
  const lookup = [{ id: serviceId }];

  if (ObjectId.isValid(serviceId)) {
    lookup.push({ _id: new ObjectId(serviceId) });
  }

  return getDatabase()
    .collection("services")
    .findOne({
      $or: lookup,
      $and: [
        { approvalStatus: "approved" },
        { isAvailable: true },
      ],
    });
}

// Find service by ID for detail view (may include pending/awaiting approval)
export async function findServiceById(serviceId) {
  const lookup = [{ id: serviceId }];

  if (ObjectId.isValid(serviceId)) {
    lookup.push({ _id: new ObjectId(serviceId) });
  }

  return getDatabase().collection("services").findOne({
    $or: lookup,
  });
}

// Validate service creation input
export function validateServiceInput(body) {
  const errors = [];

  const title = (body.title || "").trim();
  const category = (body.category || "").trim();
  const description = (body.description || "").trim();
  const basePrice = Number(body.basePrice ?? body.price);
  const estimatedDuration = (body.estimatedDuration || body.duration || "").trim();
  const serviceMode = (body.serviceMode || "").trim();
  const serviceArea = (body.serviceArea || body.area || "").trim();
  const technicianName = (body.technicianName || "").trim();
  const technicianEmail = (body.technicianEmail || "").trim();
  const image = (body.image || "").trim();

  if (title.length < 2) errors.push("Title must be at least 2 characters");
  if (title.length > 100) errors.push("Title must be at most 100 characters");
  if (!serviceCategories.includes(category)) {
    errors.push("Choose a valid service category");
  }
  if (description.length < 10) errors.push("Description must be at least 10 characters");
  if (description.length > 3000) errors.push("Description must be at most 3000 characters");
  if (!Number.isFinite(basePrice) || basePrice <= 0) errors.push("Price must be a positive number");
  if (estimatedDuration.length < 2) errors.push("Duration must be at least 2 characters");
  if (estimatedDuration.length > 80) errors.push("Duration must be at most 80 characters");
  if (!["Home Visit", "Shop Drop-off"].includes(serviceMode)) {
    errors.push("Choose a valid service mode: Home Visit or Shop Drop-off");
  }
  if (serviceArea.length > 500) errors.push("Service area must be at most 500 characters");
  if (technicianName.length > 100) errors.push("Technician name must be at most 100 characters");
  if (technicianEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(technicianEmail)) {
    errors.push("Technician email must be a valid email address");
  }
  if (image && !/^https?:\/\/.+/.test(image)) {
    errors.push("Image must be a valid HTTPS URL");
  }

  return {
    errors,
    isValid: errors.length === 0,
  };
}