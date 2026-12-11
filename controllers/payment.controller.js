import { ObjectId } from "mongodb";
import Stripe from "stripe";

import { getDatabase } from "../config/db.js";
import { findBookingById } from "../models/booking.model.js";
import { sendError } from "../utils/response.js";

function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY;

  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }

  return new Stripe(secretKey);
}

function getStripeCurrency() {
  const currency = (
    process.env.STRIPE_CURRENCY || "usd"
  ).toLowerCase();

  if (currency !== "usd") {
    throw new Error("Unsupported Stripe currency.");
  }

  return currency;
}

function isCustomerOwner(booking, user) {
  return (
    (Boolean(user?.email) &&
      booking.customerEmail === user.email) ||
    (Boolean(user?.id) &&
      String(booking.customerId) === String(user.id))
  );
}

function getBookingLookup(booking) {
  const lookup = [];

  if (booking.id) {
    lookup.push({ id: String(booking.id) });
  }

  if (booking._id) {
    lookup.push({ _id: booking._id });
  }

  return { $or: lookup };
}

function getBookingId(booking) {
  return String(booking.id || booking._id || "");
}

function toISOString(value) {
  if (!value) return null;

  const date = value instanceof Date
    ? value
    : new Date(value);

  return Number.isNaN(date.getTime())
    ? null
    : date.toISOString();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// POST /api/payments/create-checkout-session -> verifyToken, verifyCustomer
export async function createCheckoutSession(req, res) {
  const user = req.authUser;
  const bookingId = req.body?.bookingId;

  if (
    typeof bookingId !== "string" ||
    !bookingId.trim()
  ) {
    return sendError(
      res,
      "A valid booking ID is required.",
      400
    );
  }

  try {
    if (!user?.id) {
      return sendError(
        res,
        "Authenticated customer not found.",
        401
      );
    }

    const stripe = getStripe();
    const currency = getStripeCurrency();

    const booking = await findBookingById(
      bookingId.trim()
    );

    if (!booking || !isCustomerOwner(booking, user)) {
      return sendError(
        res,
        "Booking not found.",
        404
      );
    }

    if (booking.status !== "completed") {
      return sendError(
        res,
        "Only completed bookings can be paid.",
        409
      );
    }

    if (booking.paymentStatus === "paid") {
      return sendError(
        res,
        "This booking has already been paid.",
        409
      );
    }

    const amount = Number(booking.finalAmount);

    if (!Number.isFinite(amount) || amount <= 0) {
      return sendError(
        res,
        "The final booking amount is invalid.",
        400
      );
    }

    const amountInCents = Math.round(amount * 100);

    if (
      Math.abs(amountInCents / 100 - amount) > 0.000001
    ) {
      return sendError(
        res,
        "The booking amount cannot have more than two decimal places.",
        400
      );
    }

    const clientUrl = process.env.CLIENT_URL;

    if (!clientUrl) {
      return sendError(
        res,
        "CLIENT_URL is not configured.",
        503
      );
    }

    const payments = getDatabase().collection("payments");
    const bookingKey = getBookingId(booking);

    // Idempotency check: if a pending payment already exists for this bookingId + customerId, reuse it
    const existingPayment = await payments.findOne({
      bookingId: bookingKey,
      customerId: String(user.id),
      $and: [
        {
          $or: [
            { paymentStatus: "pending" },
            { status: "pending" },
          ],
        },
        {
          $or: [
            { stripeSessionId: { $exists: true, $ne: null } },
            { sessionId: { $exists: true, $ne: null } },
            { paymentIntentId: { $exists: true, $ne: null } },
          ],
        },
      ],
    });

    if (existingPayment) {
      const existingSessionId =
        existingPayment.stripeSessionId || existingPayment.sessionId;

      // If the existing session is still open, return its URL
      if (existingSessionId) {
        const existingSession = await stripe.checkout.sessions.retrieve(
          existingSessionId
        );

        if (
          existingSession.status === "open" &&
          existingSession.url
        ) {
          const updatedSession = await stripe.checkout.sessions.update(
            existingSession.id,
            {
              metadata: {
                paymentId: String(existingPayment._id),
                bookingId: bookingKey,
                customerId: String(user.id),
              },
            }
          );

          return res.status(200).json({
            data: {
              checkoutUrl: updatedSession.url,
            },
          });
        }

        if (
          existingSession.status === "complete" &&
          existingSession.payment_status === "paid"
        ) {
          // Already paid, update booking payment status
          const booking = await findBookingById(bookingKey);
          if (booking && booking.paymentStatus !== "paid") {
            await getDatabase()
              .collection("bookings")
              .updateOne(
                { ...getBookingLookup(booking), status: "completed" },
                {
                  $set: {
                    paymentStatus: "paid",
                    paidAt: new Date(),
                  },
                }
              );
          }

          // Mark payment as succeeded
          const existingTransactionId =
            typeof existingSession.payment_intent === "string"
              ? existingSession.payment_intent
              : existingPayment.transactionId ||
                existingPayment.paymentIntentId ||
                null;

          await payments.updateOne(
            { _id: existingPayment._id },
            {
              $set: {
                paymentStatus: "paid",
                status: "succeeded",
                transactionId: existingTransactionId,
                paymentIntentId: existingTransactionId,
                stripeSessionId: existingSession.id,
                sessionId: existingSession.id,
                paidAt: new Date(),
                updatedAt: new Date(),
              },
            }
          );

          return res.status(200).json({
            data: {
              checkoutUrl: existingSession.url,
            },
          });
        }

        // Session expired or error, create a new one
        await payments.updateOne(
          { _id: existingPayment._id },
          {
            $set: {
              paymentStatus: "expired",
              status: "expired",
              updatedAt: new Date(),
            },
          }
        );
      } else if (existingPayment.paymentIntentId) {
        // Use existing payment intent
        const existingIntent = await stripe.paymentIntents.retrieve(
          existingPayment.paymentIntentId
        );

        if (
          existingIntent.status === "succeeded" ||
          existingIntent.status === "charged"
        ) {
          // Already paid, update booking and payment records
          const booking = await findBookingById(bookingKey);
          if (booking && booking.paymentStatus !== "paid") {
            await getDatabase()
              .collection("bookings")
              .updateOne(
                { ...getBookingLookup(booking), status: "completed" },
                {
                  $set: {
                    paymentStatus: "paid",
                    paidAt: new Date(),
                  },
                }
              );
          }

          await payments.updateOne(
            { _id: existingPayment._id },
            {
              $set: {
                paymentStatus: "paid",
                status: "succeeded",
                transactionId:
                  existingPayment.transactionId ||
                  existingPayment.paymentIntentId ||
                  existingIntent.id,
                paymentIntentId:
                  existingPayment.paymentIntentId || existingIntent.id,
                paidAt: new Date(),
                updatedAt: new Date(),
              },
            }
          );

          return res.status(200).json({
            data: {
              checkoutUrl: undefined,
              paymentIntentId: existingPayment.paymentIntentId,
            },
          });
        }
      }
    }

    const now = new Date();

    // Create new payment record
    const paymentId = new ObjectId();
    await payments.insertOne({
      _id: paymentId,
      bookingId: bookingKey,
      serviceTitle: booking.serviceTitle || "FixMate Repair Service",
      customerId: String(user.id),
      customerName: booking.customerName || user.name || "",
      customerEmail: user.email,
      technicianName: booking.technicianName || "",
      technicianEmail: booking.technicianEmail || "",
      amount,
      currency,
      transactionId: null,
      stripeSessionId: null,
      paymentStatus: "pending",
      // Compatibility aliases used by older dashboard queries.
      status: "pending",
      sessionId: null,
      paymentIntentId: null,
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    });

    try {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: user.email,
        client_reference_id: bookingKey,
        metadata: {
          paymentId: String(paymentId),
          bookingId: bookingKey,
          customerId: String(user.id),
          customerEmail: user.email || "",
        },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: amountInCents,
              product_data: {
                name:
                  booking.serviceTitle || "FixMate Repair Service",
                description: `Booking ID: ${bookingKey}`,
              },
            },
          },
        ],
        success_url:
          `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url:
          `${clientUrl}/payment/cancel`,
      });

      await payments.updateOne(
        { _id: paymentId },
        {
          $set: {
            stripeSessionId: session.id,
            sessionId: session.id,
            checkoutUrl: session.url,
            updatedAt: new Date(),
          },
        }
      );

      return res.status(201).json({
        data: {
          checkoutUrl: session.url,
        },
      });
    } catch (error) {
      // If session creation fails, mark payment as failed
      await payments.updateOne(
        { _id: paymentId },
        {
          $set: {
            status: "failed",
            paymentStatus: "failed",
            updatedAt: new Date(),
          },
        }
      );

      throw error;
    }
  } catch (error) {
    console.error(
      "Failed to create Stripe Checkout Session:",
      error
    );

    return sendError(
      res,
      "Online payment could not be started.",
      500
    );
  }
}

// GET /api/payments/verify?session_id=... -> verifyToken, verifyCustomer
export async function verifyPayment(req, res) {
  const user = req.authUser;
  const sessionId = req.query.session_id;

  if (!sessionId || typeof sessionId !== "string") {
    return sendError(res, "Session ID is required.", 400);
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status !== "paid") {
      return sendError(res, "Payment not completed.", 409);
    }

    const bookingId = String(
      session.client_reference_id || session.metadata?.bookingId || "",
    );

    if (!bookingId) {
      return sendError(res, "Booking ID is missing.", 400);
    }

    const booking = await findBookingById(bookingId);

    if (!booking || !isCustomerOwner(booking, user)) {
      return sendError(res, "Booking not found.", 404);
    }

    if (booking.status !== "completed") {
      return sendError(res, "Only completed bookings can be paid.", 409);
    }

    const amount = Number((Number(session.amount_total) / 100).toFixed(2));
    const expectedAmount = Number(booking.finalAmount);

    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !Number.isFinite(expectedAmount) ||
      Math.abs(amount - expectedAmount) > 0.01
    ) {
      return sendError(res, "Payment amount does not match the booking.", 409);
    }

    const currency = String(session.currency || "usd").toLowerCase();

    if (currency !== getStripeCurrency()) {
      return sendError(res, "Payment currency does not match.", 409);
    }

    const transactionId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.id;

    const paymentsCollection = getDatabase().collection("payments");
    const bookingsCollection = getDatabase().collection("bookings");
    const now = new Date();

    const existingPayment = await paymentsCollection.findOne({
      bookingId,
      $or: [
        { stripeSessionId: sessionId },
        { sessionId },
      ],
    });

    let paymentId = existingPayment?._id ?? null;

    if (paymentId) {
      await paymentsCollection.updateOne(
        { _id: paymentId },
        {
          $set: {
            serviceTitle:
              booking.serviceTitle ||
              existingPayment.serviceTitle ||
              "FixMate Repair Service",
            customerName:
              booking.customerName ||
              existingPayment.customerName ||
              user.name ||
              "",
            customerEmail: booking.customerEmail || user.email,
            technicianName:
              booking.technicianName || existingPayment.technicianName || "",
            technicianEmail:
              booking.technicianEmail || existingPayment.technicianEmail || "",
            amount,
            currency,
            transactionId,
            paymentIntentId: transactionId,
            stripeSessionId: sessionId,
            sessionId,
            paymentStatus: "paid",
            status: "succeeded",
            paidAt: existingPayment.paidAt || now,
            updatedAt: now,
          },
        },
      );
    } else {
      const insertResult = await paymentsCollection.insertOne({
        bookingId,
        serviceTitle:
          booking.serviceTitle || "FixMate Repair Service",
        customerId: String(user.id),
        customerName: booking.customerName || user.name || "",
        customerEmail: booking.customerEmail || user.email,
        technicianName: booking.technicianName || "",
        technicianEmail: booking.technicianEmail || "",
        amount,
        currency,
        transactionId,
        paymentIntentId: transactionId,
        stripeSessionId: sessionId,
        sessionId,
        paymentStatus: "paid",
        status: "succeeded",
        paidAt: now,
        createdAt: now,
        updatedAt: now,
      });

      paymentId = insertResult.insertedId;
    }

    await bookingsCollection.updateOne(
      {
        ...getBookingLookup(booking),
        status: "completed",
      },
      {
        $set: {
          paymentStatus: "paid",
          paidAt: now,
          transactionId,
        },
      },
    );

    return res.status(200).json({
      data: {
        status: "paid",
        bookingId,
        paymentId: paymentId ? String(paymentId) : null,
        amount,
        currency,
        transactionId,
      },
    });
  } catch (error) {
    console.error("Payment verification failed:", error);
    return sendError(res, "Payment verification failed.", 500);
  }
}

// GET /api/payments/history -> verifyToken, verifyCustomer
export async function getCustomerPaymentHistory(req, res) {
  const user = req.authUser;

  if (!user?.id) {
    return sendError(res, "Authenticated customer not found.", 401);
  }

  const requestedPage = Number(req.query?.page);
  const requestedLimit = Number(req.query?.limit);

  const page =
    Number.isFinite(requestedPage) && requestedPage > 0
      ? Math.floor(requestedPage)
      : 1;
  const limit =
    Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(Math.floor(requestedLimit), 50)
      : 10;

  try {
    const database = getDatabase();
    const paymentsCollection = database.collection("payments");
    const bookingsCollection = database.collection("bookings");

    // Match both the stable user id and the email so older payment documents
    // (and seeded/stripe-created ones) are still found. ObjectId ids are also
    // supported in case a document was written before ids were stringified.
    const identity = [{ customerId: String(user.id) }];

    if (ObjectId.isValid(user.id)) {
      identity.push({ customerId: new ObjectId(user.id) });
    }

    if (user.email) {
      const email = String(user.email).trim();
      identity.push({ customerEmail: email });
      identity.push({
        customerEmail: {
          $regex: `^${escapeRegExp(email)}$`,
          $options: "i",
        },
      });
    }

    const filter = { $or: identity };

    const total = await paymentsCollection.countDocuments(filter);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    const safePage =
      totalPages === 0 ? 1 : Math.min(Math.max(page, 1), totalPages);

    // Always return a successful, well-formed page. An empty result is a valid
    // state ("no payments yet"), not an error.
    const payments =
      total === 0
        ? []
        : await paymentsCollection
            .find(filter)
            .sort({ createdAt: -1, paidAt: -1 })
            .skip((safePage - 1) * limit)
            .limit(limit)
            .toArray();

    const bookingIds = [
      ...new Set(
        payments
          .map((payment) => String(payment.bookingId || ""))
          .filter(Boolean),
      ),
    ];

    let bookingMap = new Map();

    if (bookingIds.length > 0) {
      const lookup = [
        { id: { $in: bookingIds } },
      ];
      const objectIds = bookingIds
        .filter((id) => ObjectId.isValid(id))
        .map((id) => new ObjectId(id));

      if (objectIds.length > 0) {
        lookup.push({ _id: { $in: objectIds } });
      }

      const bookings = await bookingsCollection
        .find({ $or: lookup })
        .toArray();

      bookingMap = new Map(
        bookings.flatMap((booking) => {
          const entries = [];
          if (booking.id) entries.push([String(booking.id), booking]);
          if (booking._id) entries.push([String(booking._id), booking]);
          return entries;
        }),
      );
    }

    const data = payments.map((payment) => {
      const booking = bookingMap.get(String(payment.bookingId || ""));

      return {
        id: String(payment._id),
        bookingId: String(payment.bookingId || ""),
        serviceTitle:
          payment.serviceTitle || booking?.serviceTitle || "Repair service",
        technicianName:
          payment.technicianName || booking?.technicianName || "—",
        technicianEmail:
          payment.technicianEmail || booking?.technicianEmail || "",
        amount: Number(payment.amount) || 0,
        currency: String(payment.currency || "usd").toUpperCase(),
        transactionId:
          payment.transactionId ||
          payment.paymentIntentId ||
          payment.stripeSessionId ||
          payment.sessionId ||
          null,
        stripeSessionId:
          payment.stripeSessionId || payment.sessionId || null,
        paymentStatus:
          payment.paymentStatus ||
          (payment.status === "succeeded" ? "paid" : payment.status) ||
          "pending",
        status: payment.status || payment.paymentStatus || "pending",
        paidAt:
          payment.paidAt ||
          payment.updatedAt ||
          payment.createdAt ||
          null,
        date:
          payment.paidAt ||
          payment.updatedAt ||
          payment.createdAt ||
          null,
      };
    });

    return res.status(200).json({
      success: true,
      data,
      total,
      pagination: {
        page: safePage,
        limit,
        total,
        totalPages,
      },
    });
  } catch (error) {
    console.error("Failed to load payment history.", error);
    return sendError(res, "Payment history could not be loaded.", 500);
  }
}


// Stripe webhook.
export async function handleStripeWebhook(req, res) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers["stripe-signature"];

  if (!webhookSecret) {
    return res.status(503).send("Stripe webhook is not configured.");
  }

  if (!signature || !Buffer.isBuffer(req.body)) {
    return res.status(400).send("Invalid webhook request.");
  }

  let event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      webhookSecret
    );
    console.log("Stripe webhook signature verified:", event.type);
  } catch (error) {
    console.error("Stripe webhook signature verification failed:", error);
    return res.status(400).send("Invalid webhook signature.");
  }

  try {
    const payments = getDatabase().collection("payments");
    const bookings = getDatabase().collection("bookings");

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;

      if (session.payment_status !== "paid") {
        return res.status(200).json({
          received: true,
        });
      }

      const paymentId = session.metadata?.paymentId;

      let payment = null;

      if (paymentId && ObjectId.isValid(paymentId)) {
        payment = await payments.findOne({
          _id: new ObjectId(paymentId),
        });
      }

      if (!payment) {
        payment = await payments.findOne({
          $or: [
            { stripeSessionId: session.id },
            { sessionId: session.id },
          ],
        });
      }

      if (!payment) {
        console.error("Payment record not found:", session.id);
        return res.status(404).send("Payment record not found.");
      }

      const bookingId = String(payment.bookingId || "");

      if (!bookingId) {
        return res.status(400).send("Booking ID is missing.");
      }

      const currentPaymentState =
        payment.paymentStatus ||
        (payment.status === "succeeded" ? "paid" : payment.status);

      if (
        currentPaymentState !== "pending" &&
        currentPaymentState !== "paid"
      ) {
        return res.status(409).send("Payment is not pending.");
      }

      const expectedAmount = Math.round(Number(payment.amount) * 100);

      if (
        !Number.isFinite(expectedAmount) ||
        session.amount_total !== expectedAmount ||
        session.currency !== payment.currency
      ) {
        console.error("Payment amount or currency mismatch.");
        return res.status(400).send("Payment amount or currency mismatch.");
      }

      const booking = await findBookingById(bookingId);

      if (!booking) {
        console.error("Booking not found:", bookingId);
        return res.status(404).send("Booking not found.");
      }

      if (booking.status !== "completed") {
        return res.status(409).send("Booking is not completed.");
      }

      const paymentIntentId =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : null;

      const transactionId =
        paymentIntentId || payment.transactionId || session.id;

      const result = await bookings.updateOne(
        {
          ...getBookingLookup(booking),
          status: "completed",
          paymentStatus: { $ne: "paid" },
        },
        {
          $set: {
            paymentStatus: "paid",
            paidAt: new Date(),
            transactionId,
            stripePaymentIntentId: paymentIntentId,
          },
        }
      );

      if (result.matchedCount === 0) {
        const latestBooking = await findBookingById(bookingId);

        if (latestBooking?.paymentStatus !== "paid") {
          return res.status(409).send("Booking payment status could not be updated.");
        }
      }

      await payments.updateOne(
        { _id: payment._id },
        {
          $set: {
            paymentStatus: "paid",
            status: "succeeded",
            transactionId,
            paymentIntentId,
            stripeSessionId: session.id,
            sessionId: session.id,
            paidAt: payment.paidAt || new Date(),
            updatedAt: new Date(),
          },
        }
      );

      console.log("Payment successfully completed:", {
        paymentId: String(payment._id),
        bookingId,
        sessionId: session.id,
      });
    }

    if (event.type === "checkout.session.expired") {
      const session = event.data.object;

      await payments.updateOne(
        {
          $or: [
            { stripeSessionId: session.id },
            { sessionId: session.id },
          ],
        },
        {
          $set: {
            paymentStatus: "expired",
            status: "expired",
            updatedAt: new Date(),
          },
        }
      );

      console.log("Checkout Session expired:", session.id);
    }

    return res.status(200).json({
      received: true,
    });
  } catch (error) {
    console.error("Stripe webhook processing failed:", error);
    return res.status(500).send("Webhook processing failed.");
  }
}
