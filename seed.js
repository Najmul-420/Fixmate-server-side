import mongoose from "mongoose";
import dotenv from "dotenv";
import { mongoClient } from "./config/db.js";

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error("❌ MONGODB_URI is not defined in .env");
  process.exit(1);
}

mongoose.connect(MONGODB_URI).then(() => {
  console.log("✅ Connected to MongoDB");
}).catch(err => {
  console.error("❌ MongoDB connection error:", err);
  process.exit(1);
});

// Wait for connection
setTimeout(async () => {
  const db = mongoClient.db("fixmate");
  const usersCollection = db.collection("user");
  const servicesCollection = db.collection("services");
  const bookingsCollection = db.collection("bookings");
  const paymentsCollection = db.collection("payments");

  try {
    // 1. Create admin user (force 'customer' if anything other than 'customer' or 'technician' is passed)
    const adminExists = await usersCollection.findOne({ role: "admin" });
    if (!adminExists) {
      await usersCollection.insertOne({
        name: "Admin User",
        email: "admin@fixmate.com",
        password: "admin123", // BetterAuth will hash this
        role: "admin",
        phone: "+8801700000000",
        area: "Dhaka",
        bio: "FixMate Administrator",
        plan: "free",
      });
      console.log("✅ Admin user created: admin@fixmate.com");
    } else {
      console.log("ℹ️ Admin user already exists");
    }

    // 2. Create technician accounts (at least 2)
    const technicianEmails = [
      "tech1@fixmate.com",
      "tech2@fixmate.com",
    ];

    for (const email of technicianEmails) {
      const exists = await usersCollection.findOne({ email });
      if (!exists) {
        await usersCollection.insertOne({
          name: email === "tech1@fixmate.com" ? "Rahim Ahmed" : "Karim Islam",
          email,
          password: "tech123",
          role: "technician",
          phone: email === "tech1@fixmate.com" ? "+8801700000001" : "+8801700000002",
          area: email === "tech1@fixmate.com" ? "Dhaka" : "Chittagong",
          bio: email === "tech1@fixmate.com" ? "Smartphone & Laptop specialist" : "AC & Refrigeration expert",
          plan: "free",
        });
        console.log(`✅ Technician created: ${email}`);
      } else {
        console.log(`ℹ️ Technician already exists: ${email}`);
      }
    }

    // 3. Create customer test accounts
    const customerEmails = [
      "customer1@fixmate.com",
      "customer2@fixmate.com",
      "customer3@fixmate.com",
    ];

    for (const email of customerEmails) {
      const exists = await usersCollection.findOne({ email });
      if (!exists) {
        await usersCollection.insertOne({
          name: email === "customer1@fixmate.com" ? "Alamin Hasan" : email === "customer2@fixmate.com" ? "Sadia Akter" : "Munir Hossain",
          email,
          password: "customer123",
          role: "customer",
          phone: email === "customer1@fixmate.com" ? "+8801700000010" : email === "customer2@fixmate.com" ? "+8801700000011" : "+8801700000012",
          area: email === "customer1@fixmate.com" ? "Dhaka" : email === "customer2@fixmate.com" ? "Chittagong" : "Khulna",
          bio: email === "customer1@fixmate.com" ? "Love my iPhone" : email === "customer2@fixmate.com" ? "AC not cooling" : "Washing machine error",
          plan: "free",
        });
        console.log(`✅ Customer created: ${email}`);
      } else {
        console.log(`ℹ️ Customer already exists: ${email}`);
      }
    }

    // 4. Create 12+ approved services across all 7 categories
    const servicesData = [
      // Smartphone (1)
      {
        title: "iPhone Screen Replacement",
        category: "Smartphone",
        description: "Replace cracked screen and digitizer for iPhone models.",
        basePrice: 2500,
        estimatedDuration: "1 hour",
        serviceMode: "Home Visit",
        serviceArea: "Dhaka",
        technicianName: "Rahim Ahmed",
        technicianEmail: "tech1@fixmate.com",
      },
      // Laptop & PC (1)
      {
        title: "Laptop Keyboard Replacement",
        category: "Laptop & PC",
        description: "Replace damaged keyboard on laptop, including keycap and backlight.",
        basePrice: 3500,
        estimatedDuration: "2 hours",
        serviceMode: "Shop Drop-off",
        serviceArea: "Dhaka",
        technicianName: "Rahim Ahmed",
        technicianEmail: "tech1@fixmate.com",
      },
      // AC (1)
      {
        title: "AC Not Cooling - Diagnosis & Service",
        category: "AC",
        description: "Diagnose and fix AC not cooling issue, gas refill if needed.",
        basePrice: 4000,
        estimatedDuration: "2 hours",
        serviceMode: "Home Visit",
        serviceArea: "Dhaka",
        technicianName: "Karim Islam",
        technicianEmail: "tech2@fixmate.com",
      },
      // Refrigerator (1)
      {
        title: "Refrigerator Not Cooling",
        category: "Refrigerator",
        description: "Fix refrigerator cooling issue, compressor or thermostat replacement.",
        basePrice: 4500,
        estimatedDuration: "3 hours",
        serviceMode: "Home Visit",
        serviceArea: "Dhaka",
        technicianName: "Karim Islam",
        technicianEmail: "tech2@fixmate.com",
      },
      // TV (1)
      {
        title: "TV Screen Repair",
        category: "TV",
        description: "Repair vertical/horizontal lines or backlight issues on LED TV.",
        basePrice: 3000,
        estimatedDuration: "2 hours",
        serviceMode: "Shop Drop-off",
        serviceArea: "Dhaka",
        technicianName: "Rahim Ahmed",
        technicianEmail: "tech1@fixmate.com",
      },
      // Washing Machine (1)
      {
        title: "Washing Machine Not Draining",
        category: "Washing Machine",
        description: "Clear drain blockage or replace pump for washing machine.",
        basePrice: 3500,
        estimatedDuration: "2 hours",
        serviceMode: "Home Visit",
        serviceArea: "Dhaka",
        technicianName: "Karim Islam",
        technicianEmail: "tech2@fixmate.com",
      },
      // Electrical (1)
      {
        title: "Electrical Short Circuit Fix",
        category: "Electrical",
        description: "Diagnose and fix electrical short circuit in home wiring.",
        basePrice: 2000,
        estimatedDuration: "1.5 hours",
        serviceMode: "Home Visit",
        serviceArea: "Dhaka",
        technicianName: "Rahim Ahmed",
        technicianEmail: "tech1@fixmate.com",
      },
      // Smartphone (2) - additional
      {
        title: "Samsung Battery Replacement",
        category: "Smartphone",
        description: "Replace degraded battery for Samsung smartphone models.",
        basePrice: 2000,
        estimatedDuration: "45 minutes",
        serviceMode: "Home Visit",
        serviceArea: "Chittagong",
        technicianName: "Karim Islam",
        technicianEmail: "tech2@fixmate.com",
      },
      // Laptop & PC (2)
      {
        title: "PC Motherboard Diagnosis",
        category: "Laptop & PC",
        description: "Diagnose and fix motherboard issues, including power failure.",
        basePrice: 3000,
        estimatedDuration: "3 hours",
        serviceMode: "Shop Drop-off",
        serviceArea: "Chittagong",
        technicianName: "Karim Islam",
        technicianEmail: "tech2@fixmate.com",
      },
      // AC (2)
      {
        title: "AC Remote Control Repair",
        category: "AC",
        description: "Fix or replace AC remote control and receiver board.",
        basePrice: 1500,
        estimatedDuration: "1 hour",
        serviceMode: "Shop Drop-off",
        serviceArea: "Khulna",
        technicianName: "Rahim Ahmed",
        technicianEmail: "tech1@fixmate.com",
      },
      // Refrigerator (2)
      {
        title: "Refrigerator Ice Maker Fix",
        category: "Refrigerator",
        description: "Repair ice maker not producing ice or leaking water.",
        basePrice: 3500,
        estimatedDuration: "2 hours",
        serviceMode: "Home Visit",
        serviceArea: "Khulna",
        technicianName: "Karim Islam",
        technicianEmail: "tech2@fixmate.com",
      },
      // TV (2)
      {
        title: "Smart TV OS Update",
        category: "TV",
        description: "Update Smart TV operating system and reinstall apps.",
        basePrice: 2500,
        estimatedDuration: "1.5 hours",
        serviceMode: "Home Visit",
        serviceArea: "Dhaka",
        technicianName: "Rahim Ahmed",
        technicianEmail: "tech1@fixmate.com",
      },
      // Washing Machine (2)
      {
        title: "Washing Machine Motor Replacement",
        category: "Washing Machine",
        description: "Replace faulty motor for washing machine drum rotation.",
        basePrice: 5000,
        estimatedDuration: "3 hours",
        serviceMode: "Shop Drop-off",
        serviceArea: "Dhaka",
        technicianName: "Karim Islam",
        technicianEmail: "tech2@fixmate.com",
      },
      // Electrical (2)
      {
        title: "Power Outlet Installation",
        category: "Electrical",
        description: "Install new power outlet and fix wiring issues.",
        basePrice: 2500,
        estimatedDuration: "2 hours",
        serviceMode: "Home Visit",
        serviceArea: "Chittagong",
        technicianName: "Rahim Ahmed",
        technicianEmail: "tech1@fixmate.com",
      },
    ];

    // Insert services with pending approval status
    for (const svc of servicesData) {
      const exists = await servicesCollection.findOne({
        title: svc.title,
        technicianEmail: svc.technicianEmail,
      });
      if (!exists) {
        await servicesCollection.insertOne({
          ...svc,
          approvalStatus: "pending",
          isAvailable: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log(`✅ Service created: ${svc.title} (pending approval)`);
      } else {
        console.log(`ℹ️ Service already exists: ${svc.title}`);
      }
    }

    // 5. Approve some services to demonstrate the flow
    const approvedServices = await servicesCollection.find({
      approvalStatus: "approved",
    }).limit(5).toArray();

    console.log(`\n📊 Summary:`);
    console.log(`   Total services: ${await servicesCollection.countDocuments({})}`);
    console.log(`   Pending approval: ${await servicesCollection.countDocuments({ approvalStatus: "pending" })}`);
    console.log(`   Approved: ${await servicesCollection.countDocuments({ approvalStatus: "approved" })}`);
    console.log(`   Rejected: ${await servicesCollection.countDocuments({ approvalStatus: "rejected" })}`);

    // 6. Create bookings in varied statuses
    const allServices = await servicesCollection.find({
      approvalStatus: "approved",
    }).limit(8).toArray();

    if (allServices.length >= 8) {
      // Create a 'requested' booking (customer1)
      const service1 = allServices[0];
      const exists1 = await bookingsCollection.findOne({
        serviceId: service1.id,
        customerEmail: "customer1@fixmate.com",
      });
      if (!exists1) {
        await bookingsCollection.insertOne({
          serviceId: service1.id,
          serviceTitle: service1.title,
          serviceImage: service1.image,
          category: service1.category,
          basePrice: service1.basePrice,
          technicianName: service1.technicianName,
          technicianEmail: service1.technicianEmail,
          customerName: "Alamin Hasan",
          customerEmail: "customer1@fixmate.com",
          customerPhone: "+8801700000010",
          address: "House #10, Road #5, Dhaka",
          preferredDate: "2024-12-20",
          problemDescription: "iPhone screen is cracked and not responding to touch. Need urgent replacement.",
          status: "requested",
          finalAmount: null,
          paymentStatus: "unpaid",
          statusHistory: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log(`✅ Booking created (requested): iPhone screen replacement`);
      } else {
        console.log(`ℹ️ Booking already exists for customer1`);
      }

      // Create an 'accepted' booking (technician1 assigned)
      const service2 = allServices[1];
      const exists2 = await bookingsCollection.findOne({
        serviceId: service2.id,
        customerEmail: "customer2@fixmate.com",
      });
      if (!exists2) {
        await bookingsCollection.insertOne({
          serviceId: service2.id,
          serviceTitle: service2.title,
          serviceImage: service2.image,
          category: service2.category,
          basePrice: service2.basePrice,
          technicianName: service2.technicianName,
          technicianEmail: service2.technicianEmail,
          customerName: "Sadia Akter",
          customerEmail: "customer2@fixmate.com",
          customerPhone: "+8801700000011",
          address: "Flat #5, Block A, Chittagong",
          preferredDate: "2024-12-25",
          problemDescription: "Laptop keyboard some keys are not working, need replacement.",
          status: "accepted",
          finalAmount: service2.basePrice,
          paymentStatus: "unpaid",
          statusHistory: [
            { status: "requested", changedAt: new Date() },
            { status: "accepted", changedAt: new Date() },
          ],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log(`✅ Booking created (accepted): Laptop keyboard replacement`);
      } else {
        console.log(`ℹ️ Booking already exists for customer2`);
      }

      // Create a 'rejected' booking
      const service3 = allServices[2];
      const exists3 = await bookingsCollection.findOne({
        serviceId: service3.id,
        customerEmail: "customer3@fixmate.com",
      });
      if (!exists3) {
        await bookingsCollection.insertOne({
          serviceId: service3.id,
          serviceTitle: service3.title,
          serviceImage: service3.image,
          category: service3.category,
          basePrice: service3.basePrice,
          technicianName: service3.technicianName,
          technicianEmail: service3.technicianEmail,
          customerName: "Munir Hossain",
          customerEmail: "customer3@fixmate.com",
          customerPhone: "+8801700000012",
          address: "House #20, Road #3, Khulna",
          preferredDate: "2024-12-30",
          problemDescription: "AC not cooling at all, need gas refill and compressor check.",
          status: "rejected",
          finalAmount: null,
          paymentStatus: "unpaid",
          statusHistory: [
            { status: "requested", changedAt: new Date() },
            { status: "rejected", changedAt: new Date() },
          ],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log(`✅ Booking created (rejected): AC diagnosis`);
      } else {
        console.log(`ℹ️ Booking already exists for customer3`);
      }

      // Create an 'in-progress' booking
      const service4 = allServices[3];
      const exists4 = await bookingsCollection.findOne({
        serviceId: service4.id,
        customerEmail: "customer1@fixmate.com",
      });
      if (!exists4) {
        await bookingsCollection.insertOne({
          serviceId: service4.id,
          serviceTitle: service4.title,
          serviceImage: service4.image,
          category: service4.category,
          basePrice: service4.basePrice,
          technicianName: service4.technicianName,
          technicianEmail: service4.technicianEmail,
          customerName: "Alamin Hasan",
          customerEmail: "customer1@fixmate.com",
          customerPhone: "+8801700000010",
          address: "House #10, Road #5, Dhaka",
          preferredDate: "2024-01-15",
          problemDescription: "Refrigerator not cooling, food getting spoilt.",
          status: "in-progress",
          finalAmount: service4.basePrice,
          paymentStatus: "unpaid",
          statusHistory: [
            { status: "requested", changedAt: new Date() },
            { status: "accepted", changedAt: new Date() },
            { status: "in-progress", changedAt: new Date() },
          ],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log(`✅ Booking created (in-progress): Refrigerator repair`);
      } else {
        console.log(`ℹ️ Booking already exists for customer1 in-progress`);
      }

      // Create a 'completed' booking (with finalAmount > 0)
      const service5 = allServices[4];
      const exists5 = await bookingsCollection.findOne({
        serviceId: service5.id,
        customerEmail: "customer2@fixmate.com",
      });
      if (!exists5) {
        await bookingsCollection.insertOne({
          serviceId: service5.id,
          serviceTitle: service5.title,
          serviceImage: service5.image,
          category: service5.category,
          basePrice: service5.basePrice,
          technicianName: service5.technicianName,
          technicianEmail: service5.technicianEmail,
          customerName: "Sadia Akter",
          customerEmail: "customer2@fixmate.com",
          customerPhone: "+8801700000011",
          address: "Flat #5, Block A, Chittagong",
          preferredDate: "2024-01-20",
          problemDescription: "TV screen has vertical lines, need repair.",
          status: "completed",
          finalAmount: service5.basePrice,
          paymentStatus: "unpaid",
          statusHistory: [
            { status: "requested", changedAt: new Date() },
            { status: "accepted", changedAt: new Date() },
            { status: "in-progress", changedAt: new Date() },
            { status: "completed", changedAt: new Date() },
          ],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log(`✅ Booking created (completed): TV repair`);
      } else {
        console.log(`ℹ️ Booking already exists for customer2 completed`);
      }

      // Create a 'cancelled' booking (customer cancelled)
      const service6 = allServices[5];
      const exists6 = await bookingsCollection.findOne({
        serviceId: service6.id,
        customerEmail: "customer3@fixmate.com",
      });
      if (!exists6) {
        await bookingsCollection.insertOne({
          serviceId: service6.id,
          serviceTitle: service6.title,
          serviceImage: service6.image,
          category: service6.category,
          basePrice: service6.basePrice,
          technicianName: service6.technicianName,
          technicianEmail: service6.technicianEmail,
          customerName: "Munir Hossain",
          customerEmail: "customer3@fixmate.com",
          customerPhone: "+8801700000012",
          address: "House #20, Road #3, Khulna",
          preferredDate: "2024-02-10",
          problemDescription: "Washing machine making noise during spin cycle.",
          status: "cancelled",
          finalAmount: null,
          paymentStatus: "unpaid",
          statusHistory: [
            { status: "requested", changedAt: new Date() },
            { status: "cancelled", changedAt: new Date() },
          ],
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        console.log(`✅ Booking created (cancelled): Washing machine`);
      } else {
        console.log(`ℹ️ Booking already exists for customer3 cancelled`);
      }
    }

    console.log("\n🌱 Database seeding completed successfully!");
    process.exit(0);

  } catch (error) {
    console.error("❌ Seeding error:", error);
    process.exit(1);
  }
}, 3000);