import { ObjectId } from "mongodb";
import { getDatabase } from "../config/db.js";
import { toServiceRecord } from "../models/service.model.js";
import { sendError } from "../utils/response.js";

// GET /api/admin/users — admin can view all user accounts.
export async function listAdminUsers(req, res) {
  try {
    const records = await getDatabase()
      .collection("user")
      .find(
        {},
        {
          projection: {
            name: 1,
            email: 1,
            image: 1,
            role: 1,
            phone: 1,
            area: 1,
            bio: 1,
            plan: 1,
            createdAt: 1,
          },
        },
      )
      .sort({ createdAt: -1, _id: -1 })
      .limit(200)
      .toArray();

    return res.status(200).json({
      data: records.map((record) => ({
        id: record.id || String(record._id),
        name: record.name ?? "",
        email: record.email ?? "",
        image: record.image ?? null,
        role: record.role ?? "customer",
        phone: record.phone ?? "",
        area: record.area ?? "",
        bio: record.bio ?? "",
        plan: record.plan ?? "free",
        createdAt:
          record.createdAt instanceof Date
            ? record.createdAt.toISOString()
            : record.createdAt ?? null,
      })),
      total: records.length,
    });
  } catch (error) {
    console.error("Failed to list accounts.", error);
    return sendError(res, "Account records could not be loaded.", 500);
  }
}

// GET /api/admin/services — every service, with optional ?status filter.
export async function listAdminServices(req, res) {
  const status = typeof req.query.status === "string" ? req.query.status : "";

  if (
    status &&
    status !== "all" &&
    !["pending", "approved", "rejected"].includes(status)
  ) {
    return sendError(res, "Unknown approval status filter.", 400);
  }

  try {
    const filter =
      status && status !== "all" ? { approvalStatus: status } : {};

    const [records, total] = await Promise.all([
      getDatabase()
        .collection("services")
        .find(filter)
        .sort({ approvalStatus: 1, createdAt: -1, _id: -1 })
        .limit(200)
        .toArray(),
      getDatabase().collection("services").countDocuments(filter),
    ]);

    return res.status(200).json({
      data: records.map(toServiceRecord),
      total,
    });
  } catch (error) {
    console.error("Failed to list admin services.", error);
    return sendError(res, "Service listings could not be loaded.", 500);
  }
}

// PATCH /api/admin/services/:id/approval — approve or reject a service.
export async function updateServiceApproval(req, res) {
  const id = req.params.id;
  const approvalStatus =
    req.body?.approvalStatus ?? req.body?.status;

  if (!["approved", "rejected", "pending"].includes(approvalStatus)) {
    return sendError(
      res,
      "approvalStatus must be approved, rejected, or pending.",
      400,
    );
  }

  try {
    const lookup = [{ id }];
    if (ObjectId.isValid(id)) {
      lookup.push({ _id: new ObjectId(id) });
    }

    const result = await getDatabase()
      .collection("services")
      .findOneAndUpdate(
        { $or: lookup },
        { $set: { approvalStatus, updatedAt: new Date() } },
        { returnDocument: "after" },
      );

    const service = result?.value ?? result;

    if (!service) {
      return sendError(res, "Service not found.", 404);
    }

    return res.status(200).json({ data: toServiceRecord(service) });
  } catch (error) {
    console.error(`Failed to update approval for service "${id}".`, error);
    return sendError(res, "Service approval could not be updated.", 500);
  }
}

// GET /api/admin/stats — dashboard counters and chart series.
export async function getAdminStats(req, res) {
  try {
    const database = getDatabase();
    const [
      totalUsers,
      totalTechnicians,
      pendingServices,
      approvedServices,
      totalServices,
      paidBookings,
      totalBookings,
      bookings,
      payments,
    ] =
      await Promise.all([
        database.collection("user").countDocuments({}),
        database.collection("user").countDocuments({ role: "technician" }),
        database.collection("services").countDocuments({ approvalStatus: "pending" }),
        database.collection("services").countDocuments({ approvalStatus: "approved" }),
        database.collection("services").countDocuments({}),
        database.collection("bookings").countDocuments({ paymentStatus: "paid" }),
        database.collection("bookings").countDocuments({}),
        database
          .collection("bookings")
          .aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])
          .toArray(),
        database
          .collection("payments")
          .aggregate([
            {
              $group: {
                _id: "$paymentStatus",
                count: { $sum: 1 },
                revenue: {
                  $sum: {
                    $cond: [
                      { $in: ["$paymentStatus", ["paid", "succeeded"]] },
                      { $ifNull: ["$amount", 0] },
                      0,
                    ],
                  },
                },
              },
            },
          ])
          .toArray(),
      ]);

    const bookingCounts = Object.fromEntries(
      bookings.map((entry) => [entry._id || "unknown", entry.count]),
    );
    const paymentCounts = Object.fromEntries(
      payments.map((entry) => [entry._id || "unknown", entry.count]),
    );
    const totalRevenue = payments.reduce(
      (sum, entry) =>
        entry._id === "paid" || entry._id === "succeeded"
          ? sum + (Number(entry.revenue) || 0)
          : sum,
      0,
    );

    return res.status(200).json({
      data: {
        totalUsers,
        totalTechnicians,
        pendingServices,
        approvedServices,
        totalServices,
        totalBookings,
        paidBookings,
        totalRevenue,
        bookingCounts,
        paymentCounts,
      },
    });
  } catch (error) {
    console.error("Failed to load admin stats.", error);
    return sendError(res, "Dashboard statistics could not be loaded.", 500);
  }
}

// PATCH /api/admin/users/:id/role — admin changes any role except their own.
export async function updateAccountRole(req, res) {
  const { id } = req.params;
  const { role } = req.body ?? {};

  if (!["customer", "technician", "admin"].includes(role)) {
    return sendError(
      res,
      "Role must be customer, technician, or admin.",
      400,
    );
  }

  if (!id || typeof id !== "string") {
    return sendError(res, "Invalid account ID.", 400);
  }

  if (id === req.authUser.id) {
    return sendError(res, "You cannot change your own role.", 403);
  }

  try {
    const lookup = [{ id }];

    if (ObjectId.isValid(id)) {
      lookup.push({ _id: new ObjectId(id) });
    }

    const users = getDatabase().collection("user");
    const target = await users.findOne({ $or: lookup });

    if (!target) {
      return sendError(res, "User account not found.", 404);
    }

    const result = await users.updateOne(
      { _id: target._id },
      {
        $set: {
          role,
          updatedAt: new Date(),
        },
      },
    );

    if (result.matchedCount === 0) {
      return sendError(res, "Account role could not be updated.", 409);
    }

    // Invalidate existing sessions so the user must sign in again.
    const sessionLookup = [{ userId: String(target._id) }];

    if (ObjectId.isValid(String(target._id))) {
      sessionLookup.push({
        userId: new ObjectId(String(target._id)),
      });
    }

    await getDatabase()
      .collection("session")
      .deleteMany({ $or: sessionLookup });

    return res.status(200).json({
      message: "Account role updated successfully. The user must sign in again.",
      data: {
        id: String(target._id),
        name: target.name ?? "",
        email: target.email ?? "",
        role,
      },
    });
  } catch (error) {
    console.error("Failed to update account role.", error);
    return sendError(res, "Account role could not be updated.", 500);
  }
}

// GET /api/admin/bookings — admin overview with optional ?status filter.
export async function listAdminBookings(req, res) {
  const searchParams = new URL(req.originalUrl, "http://localhost").searchParams;
  const status = searchParams.get("status");

  if (status) {
    // Validate status
    const { BOOKING_STATUSES } = await import("../models/booking.model.js");
    if (!BOOKING_STATUSES.includes(status)) {
      return sendError(res, "Unknown booking status filter.", 400);
    }
  }

  try {
    const filter = status ? { status } : {};
    const [records, total] = await Promise.all([
      getDatabase()
        .collection("bookings")
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(200)
        .toArray(),
      getDatabase().collection("bookings").countDocuments(filter),
    ]);

    return res.status(200).json({
      data: records.map((record) => ({
        id: record.id || String(record._id),
        serviceId: record.serviceId,
        serviceTitle: record.serviceTitle,
        category: record.category,
        customerName: record.customerName,
        customerEmail: record.customerEmail,
        technicianName: record.technicianName,
        technicianEmail: record.technicianEmail,
        status: record.status,
        finalAmount: record.finalAmount,
        paymentStatus: record.paymentStatus,
        createdAt: record.createdAt instanceof Date
          ? record.createdAt.toISOString()
          : record.createdAt ?? null,
      })),
      total,
    });
  } catch (error) {
    console.error("Failed to list all bookings.", error);
    return sendError(res, "Booking records could not be loaded.", 500);
  }
}

// GET /api/admin/payments — admin transaction list and revenue summary.
export async function listAdminPayments(req, res) {
  try {
    const database = getDatabase();
    const paymentsCollection = database.collection("payments");
    const bookingsCollection = database.collection("bookings");

    const [payments, total, statusStats] = await Promise.all([
      paymentsCollection
        .find({})
        .sort({ createdAt: -1, _id: -1 })
        .limit(200)
        .toArray(),

      paymentsCollection.countDocuments({}),

      paymentsCollection
        .aggregate([
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
              revenue: {
                $sum: {
                  $cond: [
                    { $eq: ["$status", "succeeded"] },
                    { $ifNull: ["$amount", 0] },
                    0,
                  ],
                },
              },
            },
          },
        ])
        .toArray(),
    ]);

    const bookingIds = [
      ...new Set(
        payments.map((payment) => String(payment.bookingId || "")).filter(Boolean),
      ),
    ];

    let bookings = [];

    if (bookingIds.length > 0) {
      const bookingLookup = [
        { id: { $in: bookingIds } },
      ];

      const objectIds = bookingIds
        .filter((id) => ObjectId.isValid(id))
        .map((id) => new ObjectId(id));

      if (objectIds.length > 0) {
        bookingLookup.push({
          _id: { $in: objectIds },
        });
      }

      bookings = await bookingsCollection
        .find({ $or: bookingLookup })
        .toArray();
    }

    const bookingMap = new Map();

    for (const booking of bookings) {
      if (booking.id) {
        bookingMap.set(String(booking.id), booking);
      }

      if (booking._id) {
        bookingMap.set(String(booking._id), booking);
      }
    }

    const transactions = payments.map((payment) => {
      const bookingId = String(payment.bookingId || "");
      const booking = bookingMap.get(bookingId);
      const paymentState =
        payment.paymentStatus || payment.status || "unknown";

      return {
        id: String(payment._id),
        transactionId:
          payment.transactionId ||
          payment.paymentIntentId ||
          payment.stripeSessionId ||
          payment.sessionId ||
          String(payment._id),
        bookingId,
        bookingTitle:
          payment.serviceTitle || booking?.serviceTitle || "Unavailable booking",
        customerName:
          payment.customerName ||
          booking?.customerName ||
          payment.customerEmail ||
          "Unknown customer",
        customerEmail:
          payment.customerEmail ||
          booking?.customerEmail ||
          "",
        technicianName:
          payment.technicianName || booking?.technicianName || "—",
        amount: Number(payment.amount) || 0,
        currency: String(payment.currency || "usd").toUpperCase(),
        date:
          payment.paidAt ||
          payment.updatedAt ||
          payment.createdAt
            ? new Date(
                payment.paidAt ||
                  payment.updatedAt ||
                  payment.createdAt,
              ).toISOString()
            : null,
        status: paymentState,
      };
    });

    const summary = {
      totalTransactions: total,
      successfulTransactions: 0,
      pendingTransactions: 0,
      failedTransactions: 0,
      expiredTransactions: 0,
      totalRevenue: 0,
      currency: "USD",
    };

    for (const stat of statusStats) {
      if (stat._id === "succeeded" || stat._id === "paid") {
        summary.successfulTransactions += stat.count;
        summary.totalRevenue += Number(stat.revenue) || 0;
      }

      if (stat._id === "pending") {
        summary.pendingTransactions = stat.count;
      }

      if (stat._id === "failed") {
        summary.failedTransactions = stat.count;
      }

      if (stat._id === "expired") {
        summary.expiredTransactions = stat.count;
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        transactions,
        total,
        summary,
      },
    });
  } catch (error) {
    console.error("Failed to load admin transactions:", error);
    return sendError(
      res,
      "Transaction records could not be loaded.",
      500,
    );
  }
}