with open('D:/assingment-9/assignment-9/fixmate-server/controllers/payment.controller.js', 'r', errors='ignore') as f:
    content = f.read()

# Restore the handleStripeWebhook function
# The file should end with the webhook function having proper content
# Let me find where the webhook function should end

# Read the full file and check its structure
lines = content.split('\n')

# Find the line with "// Stripe webhook." and restore the function
# The webhook function should have its body
# Let me just replace the broken section

# The issue is that the file ends at line 514 with just "// Stripe webhook.\n export async function handleStripeWebhook(req, res) {"
# We need to restore the full webhook function

# Let me construct the proper ending
proper_ending = '''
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
'''

# Replace the broken ending with the proper one
# Find the position after line 509 (the closing of getCustomerPaymentHistory)
lines = content.split('\n')
# Find the line with "// Stripe webhook."
for i, line in enumerate(lines):
    if '// Stripe webhook.' in line:
        # Replace from this line to the end
        new_lines = lines[:i] + proper_ending.split('\n')
        content = '\n'.join(new_lines)
        break

with open('D:/assingment-9/assignment-9/fixmate-server/controllers/payment.controller.js', 'w', errors='ignore') as f:
    f.write(content)
print("Fixed payment controller ending")