/**
 * FixMate database seed.
 *
 * Accounts are created through Better Auth's email/password sign-up so the
 * credential hashes match what the live sign-in endpoint expects. Roles are
 * applied afterwards because public registration deliberately cannot create
 * administrators.
 *
 * Run with: node seed.js
 */
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";

dotenv.config();

if (!process.env.MONGODB_URI) {
  console.error("❌ MONGODB_URI is not defined in .env");
  process.exit(1);
}

const { connectToMongoDB, getDatabase } = await import("./config/db.js");
const { auth } = await import("./config/auth.js");
const { hashPassword } = await import("better-auth/crypto");

await connectToMongoDB();

const db = getDatabase();
const usersCollection = db.collection("user");
const accountsCollection = db.collection("account");
const sessionsCollection = db.collection("session");
const servicesCollection = db.collection("services");
const bookingsCollection = db.collection("bookings");
const paymentsCollection = db.collection("payments");

const categoryImages = {
  Smartphone:
    "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1200&q=80",
  "Laptop & PC":
    "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=1200&q=80",
  AC: "https://images.unsplash.com/photo-1631545806609-24b0c0f52d1c?auto=format&fit=crop&w=1200&q=80",
  Refrigerator:
    "https://images.unsplash.com/photo-1584568694244-14fbdf83bd30?auto=format&fit=crop&w=1200&q=80",
  TV: "https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?auto=format&fit=crop&w=1200&q=80",
  "Washing Machine":
    "https://images.unsplash.com/photo-1626806787461-102c1bfaaea1?auto=format&fit=crop&w=1200&q=80",
  Electrical:
    "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=1200&q=80",
};

const seedAccounts = [
  {
    name: "Admin User",
    email: "admin@fixmate.com",
    password: "Admin123",
    role: "admin",
    phone: "+8801700000000",
    area: "Dhaka",
    bio: "FixMate platform administrator.",
  },
  {
    name: "Rahim Ahmed",
    email: "tech1@fixmate.com",
    password: "Tech1234",
    role: "technician",
    phone: "+8801700000001",
    area: "Dhaka",
    bio: "Smartphone and laptop repair specialist with 8 years of experience.",
  },
  {
    name: "Karim Islam",
    email: "tech2@fixmate.com",
    password: "Tech1234",
    role: "technician",
    phone: "+8801700000002",
    area: "Chittagong",
    bio: "AC, refrigeration, and home appliance expert.",
  },
  {
    name: "Alamin Hasan",
    email: "customer1@fixmate.com",
    password: "Customer123",
    role: "customer",
    phone: "+8801700000010",
    area: "Dhaka",
    bio: "FixMate customer demo account.",
  },
  {
    name: "Sadia Akter",
    email: "customer2@fixmate.com",
    password: "Customer123",
    role: "customer",
    phone: "+8801700000011",
    area: "Chittagong",
    bio: "FixMate customer demo account.",
  },
  {
    name: "Munir Hossain",
    email: "customer3@fixmate.com",
    password: "Customer123",
    role: "customer",
    phone: "+8801700000012",
    area: "Khulna",
    bio: "FixMate customer demo account.",
  },
];

async function findUser(email) {
  return usersCollection.findOne({ email });
}

async function removeBrokenAccount(user) {
  // Older seeds wrote plaintext passwords straight into the user document,
  // which Better Auth cannot authenticate. Remove those records so they can be
  // recreated through the real sign-up flow.
  await sessionsCollection.deleteMany({ userId: user.id });
  await accountsCollection.deleteMany({ userId: user.id });
  await usersCollection.deleteOne({ _id: user._id });
}

async function ensureCredentialAccount(user, email, password) {
  const account = await accountsCollection.findOne({
    userId: user.id,
    providerId: "credential",
  });

  if (account) {
    // Keep the documented demo password working even on an existing database.
    await accountsCollection.updateOne(
      { _id: account._id },
      {
        $set: {
          password: await hashPassword(password),
          updatedAt: new Date(),
        },
      },
    );
    return;
  }

  await accountsCollection.insertOne({
    id: randomUUID(),
    accountId: String(user.id),
    providerId: "credential",
    userId: String(user.id),
    password: await hashPassword(password),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

async function ensureAccount(account) {
  let user = await findUser(account.email);

  if (user) {
    const credential = await accountsCollection.findOne({
      userId: user.id,
      providerId: "credential",
    });

    if (!credential) {
      await removeBrokenAccount(user);
      user = null;
    }
  }

  if (!user) {
    await auth.api.signUpEmail({
      body: {
        name: account.name,
        email: account.email,
        password: account.password,
        // Better Auth's sign-up hook only allows customer/technician; an admin
        // role is promoted below with a direct database update.
        role: account.role === "technician" ? "technician" : "customer",
        phone: account.phone,
        area: account.area,
        bio: account.bio,
      },
    });

    user = await findUser(account.email);
    if (!user) {
      throw new Error(`Sign-up succeeded but ${account.email} was not found.`);
    }

    console.log(`✅ Account created: ${account.email}`);
  } else {
    console.log(`ℹ️ Account already exists: ${account.email}`);
  }

  await ensureCredentialAccount(user, account.email, account.password);

  await usersCollection.updateOne(
    { _id: user._id },
    {
      $set: {
        role: account.role,
        name: account.name,
        phone: account.phone,
        area: account.area,
        bio: account.bio,
        emailVerified: true,
        updatedAt: new Date(),
      },
    },
  );

  return { ...user, ...account, id: String(user.id) };
}

const seededUsers = {};
for (const account of seedAccounts) {
  seededUsers[account.email] = await ensureAccount(account);
}

const pendingTitles = new Set(["Smart TV OS Update", "Power Outlet Installation"]);

const servicesData = [
  {
    title: "iPhone Screen Replacement",
    category: "Smartphone",
    description:
      "Replace a cracked screen and digitizer for iPhone models with original-quality parts and a 30-day warranty.",
    basePrice: 2500,
    estimatedDuration: "1 hour",
    serviceMode: "Home Visit",
    serviceArea: "Dhaka",
    technicianName: "Rahim Ahmed",
    technicianEmail: "tech1@fixmate.com",
  },
  {
    title: "Laptop Keyboard Replacement",
    category: "Laptop & PC",
    description:
      "Replace a damaged laptop keyboard, including keycaps and backlight, with a tested replacement part.",
    basePrice: 3500,
    estimatedDuration: "2 hours",
    serviceMode: "Shop Drop-off",
    serviceArea: "Dhaka",
    technicianName: "Rahim Ahmed",
    technicianEmail: "tech1@fixmate.com",
  },
  {
    title: "AC Not Cooling - Diagnosis & Service",
    category: "AC",
    description:
      "Diagnose and repair AC cooling problems, including gas refills, filter cleaning, and compressor checks.",
    basePrice: 4000,
    estimatedDuration: "2 hours",
    serviceMode: "Home Visit",
    serviceArea: "Dhaka",
    technicianName: "Karim Islam",
    technicianEmail: "tech2@fixmate.com",
  },
  {
    title: "Refrigerator Not Cooling",
    category: "Refrigerator",
    description:
      "Fix refrigerator cooling issues with compressor, thermostat, or gas-leak diagnostics and repair.",
    basePrice: 4500,
    estimatedDuration: "3 hours",
    serviceMode: "Home Visit",
    serviceArea: "Dhaka",
    technicianName: "Karim Islam",
    technicianEmail: "tech2@fixmate.com",
  },
  {
    title: "TV Screen Repair",
    category: "TV",
    description:
      "Repair vertical or horizontal lines, backlight failures, and panel issues on LED and LCD televisions.",
    basePrice: 3000,
    estimatedDuration: "2 hours",
    serviceMode: "Shop Drop-off",
    serviceArea: "Dhaka",
    technicianName: "Rahim Ahmed",
    technicianEmail: "tech1@fixmate.com",
  },
  {
    title: "Washing Machine Not Draining",
    category: "Washing Machine",
    description:
      "Clear drain blockages or replace the drain pump so your washing machine drains and spins normally.",
    basePrice: 3500,
    estimatedDuration: "2 hours",
    serviceMode: "Home Visit",
    serviceArea: "Dhaka",
    technicianName: "Karim Islam",
    technicianEmail: "tech2@fixmate.com",
  },
  {
    title: "Electrical Short Circuit Fix",
    category: "Electrical",
    description:
      "Diagnose and repair short circuits and faulty home wiring safely, including breaker and outlet checks.",
    basePrice: 2000,
    estimatedDuration: "1.5 hours",
    serviceMode: "Home Visit",
    serviceArea: "Dhaka",
    technicianName: "Rahim Ahmed",
    technicianEmail: "tech1@fixmate.com",
  },
  {
    title: "Samsung Battery Replacement",
    category: "Smartphone",
    description:
      "Replace a degraded Samsung smartphone battery with a tested cell and verify charging performance.",
    basePrice: 2000,
    estimatedDuration: "45 minutes",
    serviceMode: "Home Visit",
    serviceArea: "Chittagong",
    technicianName: "Karim Islam",
    technicianEmail: "tech2@fixmate.com",
  },
  {
    title: "PC Motherboard Diagnosis",
    category: "Laptop & PC",
    description:
      "Diagnose motherboard and power failures, identify faulty components, and recommend the best repair path.",
    basePrice: 3000,
    estimatedDuration: "3 hours",
    serviceMode: "Shop Drop-off",
    serviceArea: "Chittagong",
    technicianName: "Karim Islam",
    technicianEmail: "tech2@fixmate.com",
  },
  {
    title: "AC Remote Control Repair",
    category: "AC",
    description:
      "Fix or replace an AC remote control and receiver board, including pairing and function testing.",
    basePrice: 1500,
    estimatedDuration: "1 hour",
    serviceMode: "Shop Drop-off",
    serviceArea: "Khulna",
    technicianName: "Rahim Ahmed",
    technicianEmail: "tech1@fixmate.com",
  },
  {
    title: "Refrigerator Ice Maker Fix",
    category: "Refrigerator",
    description:
      "Repair ice makers that stop producing ice or leak water, including valve and line inspections.",
    basePrice: 3500,
    estimatedDuration: "2 hours",
    serviceMode: "Home Visit",
    serviceArea: "Khulna",
    technicianName: "Karim Islam",
    technicianEmail: "tech2@fixmate.com",
  },
  {
    title: "Smart TV OS Update",
    category: "TV",
    description:
      "Update a Smart TV operating system, reinstall streaming apps, and tune network and picture settings.",
    basePrice: 2500,
    estimatedDuration: "1.5 hours",
    serviceMode: "Home Visit",
    serviceArea: "Dhaka",
    technicianName: "Rahim Ahmed",
    technicianEmail: "tech1@fixmate.com",
  },
  {
    title: "Washing Machine Motor Replacement",
    category: "Washing Machine",
    description:
      "Replace a faulty washing machine motor and verify drum rotation, drainage, and spin cycles.",
    basePrice: 5000,
    estimatedDuration: "3 hours",
    serviceMode: "Shop Drop-off",
    serviceArea: "Dhaka",
    technicianName: "Karim Islam",
    technicianEmail: "tech2@fixmate.com",
  },
  {
    title: "Power Outlet Installation",
    category: "Electrical",
    description:
      "Install a new power outlet and fix related wiring issues with proper safety testing.",
    basePrice: 2500,
    estimatedDuration: "2 hours",
    serviceMode: "Home Visit",
    serviceArea: "Chittagong",
    technicianName: "Rahim Ahmed",
    technicianEmail: "tech1@fixmate.com",
  },
];

const now = new Date();

for (const [index, service] of servicesData.entries()) {
  const exists = await servicesCollection.findOne({
    title: service.title,
    technicianEmail: service.technicianEmail,
  });

  if (exists) {
    console.log(`ℹ️ Service already exists: ${service.title}`);
    continue;
  }

  const approvalStatus = pendingTitles.has(service.title)
    ? "pending"
    : "approved";

  await servicesCollection.insertOne({
    ...service,
    image: categoryImages[service.category] || categoryImages.Smartphone,
    approvalStatus,
    isAvailable: true,
    createdAt: new Date(now.getTime() - index * 60_000),
    updatedAt: new Date(now.getTime() - index * 60_000),
  });

  console.log(`✅ Service created (${approvalStatus}): ${service.title}`);
}

const approvedServices = await servicesCollection
  .find({ approvalStatus: "approved", isAvailable: true })
  .sort({ createdAt: -1 })
  .limit(10)
  .toArray();

function serviceId(service) {
  return String(service.id || service._id);
}

async function createBooking({
  service,
  customerEmail,
  status,
  finalAmount = null,
  paymentStatus = "unpaid",
  address,
  preferredDate,
  problemDescription,
  history,
}) {
  if (!service) {
    console.warn("⚠️ Skipping booking because its service is missing.");
    return null;
  }

  const customer = seededUsers[customerEmail];
  const id = serviceId(service);

  const exists = await bookingsCollection.findOne({
    serviceId: id,
    customerEmail,
  });

  if (exists) {
    console.log(`ℹ️ Booking already exists: ${service.title} / ${customerEmail}`);
    return exists;
  }

  const statusHistory = history.map((entry) => ({
    status: entry,
    changedAt: new Date(),
  }));

  const booking = {
    serviceId: id,
    serviceTitle: service.title,
    serviceImage: service.image || "",
    category: service.category,
    basePrice: service.basePrice,
    technicianName: service.technicianName,
    technicianEmail: service.technicianEmail,
    customerName: customer?.name || customerEmail,
    customerEmail,
    customerPhone: customer?.phone || "",
    address,
    preferredDate,
    problemDescription,
    status,
    finalAmount,
    paymentStatus,
    statusHistory,
    createdAt: new Date(now.getTime() - Math.random() * 86_400_000 * 5),
    updatedAt: new Date(),
  };

  const result = await bookingsCollection.insertOne(booking);
  console.log(`✅ Booking created (${status}): ${service.title}`);
  return { ...booking, _id: result.insertedId, id: String(result.insertedId) };
}

const requestedBooking = await createBooking({
  service: approvedServices[0],
  customerEmail: "customer1@fixmate.com",
  status: "requested",
  address: "House 10, Road 5, Dhanmondi, Dhaka",
  preferredDate: "2026-12-15",
  problemDescription:
    "My iPhone screen is cracked and the touch is not responding. I need an urgent replacement.",
  history: ["requested"],
});

await createBooking({
  service: approvedServices[1],
  customerEmail: "customer2@fixmate.com",
  status: "accepted",
  finalAmount: approvedServices[1]?.basePrice ?? null,
  address: "Flat 5, Block A, Agrabad, Chittagong",
  preferredDate: "2026-12-18",
  problemDescription:
    "Several laptop keyboard keys stopped working. I need a replacement keyboard.",
  history: ["requested", "accepted"],
});

await createBooking({
  service: approvedServices[2],
  customerEmail: "customer3@fixmate.com",
  status: "rejected",
  address: "House 20, Road 3, Khalishpur, Khulna",
  preferredDate: "2026-12-20",
  problemDescription:
    "The AC is not cooling at all. I think it needs a gas refill and a compressor check.",
  history: ["requested", "rejected"],
});

await createBooking({
  service: approvedServices[3],
  customerEmail: "customer1@fixmate.com",
  status: "in-progress",
  finalAmount: approvedServices[3]?.basePrice ?? null,
  address: "House 10, Road 5, Dhanmondi, Dhaka",
  preferredDate: "2026-12-10",
  problemDescription:
    "The refrigerator is not cooling and food is spoiling. Please check the compressor.",
  history: ["requested", "accepted", "in-progress"],
});

const paidBooking = await createBooking({
  service: approvedServices[4],
  customerEmail: "customer2@fixmate.com",
  status: "completed",
  finalAmount: approvedServices[4]?.basePrice ?? null,
  paymentStatus: "paid",
  address: "Flat 5, Block A, Agrabad, Chittagong",
  preferredDate: "2026-11-28",
  problemDescription:
    "The TV screen shows vertical lines. The technician repaired the panel.",
  history: ["requested", "accepted", "in-progress", "completed"],
});

await createBooking({
  service: approvedServices[5],
  customerEmail: "customer3@fixmate.com",
  status: "cancelled",
  address: "House 20, Road 3, Khalishpur, Khulna",
  preferredDate: "2026-12-22",
  problemDescription:
    "The washing machine makes noise during the spin cycle. I cancelled because I am travelling.",
  history: ["requested", "cancelled"],
});

await createBooking({
  service: approvedServices[6],
  customerEmail: "customer1@fixmate.com",
  status: "completed",
  finalAmount: approvedServices[6]?.basePrice ?? null,
  paymentStatus: "unpaid",
  address: "House 10, Road 5, Dhanmondi, Dhaka",
  preferredDate: "2026-11-25",
  problemDescription:
    "A short circuit tripped the breaker. The technician fixed the wiring.",
  history: ["requested", "accepted", "in-progress", "completed"],
});

if (paidBooking) {
  const existingPayment = await paymentsCollection.findOne({
    bookingId: String(paidBooking._id),
  });

  if (!existingPayment) {
    const paidAt = new Date(now.getTime() - 86_400_000 * 2);

    await paymentsCollection.insertOne({
      bookingId: String(paidBooking._id),
      serviceTitle: paidBooking.serviceTitle,
      customerId: seededUsers["customer2@fixmate.com"]?.id || "",
      customerName: paidBooking.customerName,
      customerEmail: paidBooking.customerEmail,
      technicianName: paidBooking.technicianName,
      technicianEmail: paidBooking.technicianEmail,
      amount: Number(paidBooking.finalAmount) || 0,
      currency: "usd",
      transactionId: "seed_txn_paid_001",
      paymentIntentId: "seed_pi_paid_001",
      stripeSessionId: "seed_cs_paid_001",
      sessionId: "seed_cs_paid_001",
      paymentStatus: "paid",
      status: "succeeded",
      paidAt,
      createdAt: paidAt,
      updatedAt: paidAt,
    });

    await bookingsCollection.updateOne(
      { _id: paidBooking._id },
      {
        $set: {
          paymentStatus: "paid",
          transactionId: "seed_txn_paid_001",
          paidAt,
          updatedAt: new Date(),
        },
      },
    );

    console.log("✅ Paid sample payment created");
  }
}

console.log("\n📊 Summary:");
console.log(`   Users: ${await usersCollection.countDocuments({})}`);
console.log(`   Services: ${await servicesCollection.countDocuments({})}`);
console.log(
  `   Pending approvals: ${await servicesCollection.countDocuments({ approvalStatus: "pending" })}`,
);
console.log(
  `   Approved services: ${await servicesCollection.countDocuments({ approvalStatus: "approved" })}`,
);
console.log(`   Bookings: ${await bookingsCollection.countDocuments({})}`);
console.log(`   Payments: ${await paymentsCollection.countDocuments({})}`);

console.log("\n🔑 Demo accounts:");
for (const account of seedAccounts) {
  console.log(`   ${account.role.padEnd(10)} ${account.email} / ${account.password}`);
}

console.log("\n🌱 Database seeding completed successfully!");
process.exit(0);
