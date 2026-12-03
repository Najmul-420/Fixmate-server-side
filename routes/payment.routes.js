// import { Router } from "express";
// import {
//   createCheckoutSession,
//   getCustomerPaymentHistory,
//   handleStripeWebhook,
//   verifyPayment,
// } from "../controllers/payment.controller.js";
// import {
//   verifyToken,
//   verifyCustomer,
// } from "../middleware/auth.middleware.js";

// const router = Router();

// // POST /api/payments/create-checkout-session -> verifyToken, verifyCustomer
// router.post(
//   "/api/payments/create-checkout-session",
//   verifyToken(),
//   verifyCustomer(),
//   createCheckoutSession
// );

// // GET /api/payments/verify -> verifyToken, verifyCustomer
// router.get(
//   "/api/payments/verify",
//   verifyToken(),
//   verifyCustomer(),
//   verifyPayment
// );

// // GET /api/payments/history -> verifyToken, verifyCustomer
// router.get(
//   "/api/payments/history",
//   verifyToken(),
//   verifyCustomer(),
//   getCustomerPaymentHistory
// );

// // Stripe webhook.
// router.post(
//   "/api/payments/webhook",
//   handleStripeWebhook
// );

// export default router;