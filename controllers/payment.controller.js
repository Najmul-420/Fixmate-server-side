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
      status: "pending",
      $or: [
        { sessionId: { $exists: true } },
        { paymentIntentId: { $exists: true } },
      ],
    });

    if (existingPayment) {
      // If the existing session is still open, return its URL
      if (existingPayment.sessionId) {
        const existingSession = await stripe.checkout.sessions.retrieve(
          existingPayment.sessionId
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
          await payments.updateOne(
            { _id: existingPayment._id },
            {
              $set: {
                status: "succeeded",
                paymentIntentId: existingPayment.paymentIntentId,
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
                status: "succeeded",
                paymentIntentId: existingPayment.paymentIntentId,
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
      customerId: String(user.id),
      customerEmail: user.email,
      amount,
      currency,
      status: "pending",
      sessionId: null,
      paymentIntentId: null,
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
          `${clientUrl}/dashboard/customer/bookings?payment=success` +
          `&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url:
          `${clientUrl}/dashboard/customer/bookings?payment=cancelled`,
      });

      await payments.updateOne(
        { _id: paymentId },
        {
          $set: {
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

  if (!sessionId) {
    return sendError(res, "Session ID is required.", 400);
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status !== "paid") {
      return sendError(
        res,
        "Payment not completed.",
        409
      );
    }

    const bookingId = String(session.client_reference_id || "");
    const paymentId = String(session.metadata?.paymentId || "");

    if (!bookingId) {
      return sendError(res, "Booking ID is missing.", 400);
    }

    const paymentsCollection = getDatabase().collection("payments");
    const bookingsCollection = getDatabase().collection("bookings");

    // Check if this payment already exists for this booking (idempotency)
    let payment = await paymentsCollection.findOne({
      bookingId,
      $or: [
        { sessionId: sessionId },
        { paymentIntentId: paymentId },
      ],
    });

    if (!payment) {
      // Create payment record if it doesn't exist
      const amount = Math.round(
        Number(session.amount_total) / 100
      );

      payment = await paymentsCollection.insertOne({
        bookingId,
        customerId: user.id,
        customerEmail: user.email,
        amount,
        currency: session.currency || "usd",
        status: "succeeded",
        sessionId,
        paymentIntentId: paymentId,
        paidAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      }).then(() => {
        return {
          ...payment,
          _id: payment.insertedId,
        };
      });
    }

    // Update booking payment status
    const booking = await findBookingById(bookingId);
    if (booking) {
      await bookingsCollection.updateOne(
        { ...getBookingLookup(booking) },
        {
          $set: {
            paymentStatus: "paid",
            paidAt: new Date(),
          },
        }
      );
    }

    return res.status(200).json({
      data: {
        status: "paid",
        bookingId,
        amount: session.amount_total,
        currency: session.currency,
      },
    });
  } catch (error) {
    console.error("Payment verification failed:", error);
    return sendError(
      res,
      "Payment verification failed.",
      500
    );
  }
}

// GET /api/payments/history -> verifyToken, verifyCustomer
export async function getCustomerPaymentHistory(req, res) {
  const user = req.authUser;
  
  if (!user?.id) {
    return sendError(res, "Authenticated customer not found.", 401);
  }

  const paymentsCollection = getDatabase().collection("payments");
  
  const payments = await paymentsCollection
    .find({ customerId: user.id })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();

  return res.status(200).json({
    success: true,
    data: payments
  });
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
          sessionId: session.id,
        });
      }

      if (!payment) {
        payment = await payments.findOne({
          sessionId: session.id,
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

      if (
        payment.status !== "pending" &&
        payment.status !== "succeeded"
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
            status: "succeeded",
            paymentIntentId,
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
          sessionId: session.id,
        },
        {
          $set: {
            status: "pending",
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
