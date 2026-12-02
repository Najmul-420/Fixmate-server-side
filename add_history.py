with open('D:/assingment-9/assignment-9/fixmate-server/controllers/payment.controller.js', 'r', errors='ignore') as f:
    content = f.read()

# Add getCustomerPaymentHistory function before handleStripeWebhook
new_function = '''// GET /api/payments/history -> verifyToken, verifyCustomer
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
export async function handleStripeWebhook(req, res) {'''

if '// Stripe webhook.' in content and 'export async function handleStripeWebhook' in content:
    # Try to find the exact position
    idx = content.find('// Stripe webhook.')
    if idx >= 0:
        # Insert before the webhook function
        content = content[:idx] + new_function + '\n\n'
        with open('D:/assingment-9/assignment-9/fixmate-server/controllers/payment.controller.js', 'w', errors='ignore') as f:
            f.write(content)
        print("Added getCustomerPaymentHistory function")
    else:
        print("Could not find webhook position")
else:
    print("Could not find the expected pattern")