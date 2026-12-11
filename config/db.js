
import { MongoClient } from "mongodb";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI is missing in environment variables.");
}

export const DATABASE_NAME = "fixmate";

/**
 * MongoClient options tuned for Vercel serverless / edge-style runtimes.
 *
 * - `maxPoolSize` is intentionally small: every serverless instance keeps its
 *   own pool, so a huge pool per instance would exhaust Atlas connections.
 * - Short timeouts make cold-start failures surface quickly instead of
 *   hanging until the Vercel function times out.
 * - `retryWrites`/`retryReads` keep transient Atlas blips from failing a request.
 */
const clientOptions = {
  maxPoolSize: 10,
  minPoolSize: 0,
  serverSelectionTimeoutMS: 10_000,
  connectTimeoutMS: 10_000,
  socketTimeoutMS: 45_000,
  retryWrites: true,
  retryReads: true,
};

export const mongoClient = new MongoClient(MONGODB_URI, clientOptions);

let connectionPromise;

export function getDatabase() {
  return mongoClient.db(DATABASE_NAME);
}

/**
 * Connect once per serverless instance and reuse the connection.
 *
 * The promise is cached so concurrent cold-start requests share a single
 * connection attempt. On failure the cache is cleared so the next request can
 * retry instead of being stuck with a rejected promise.
 */
export async function connectToMongoDB() {
  if (!connectionPromise) {
    connectionPromise = mongoClient
      .connect()
      .then(async () => {
        // A successful `connect()` can still point at an unhealthy node; a
        // cheap ping proves the deployment can actually query the database.
        await mongoClient.db(DATABASE_NAME).command({ ping: 1 });
        console.log(`Successfully connected to MongoDB (${DATABASE_NAME}).`);
        return getDatabase();
      })
      .catch((error) => {
        connectionPromise = undefined;
        console.error("MongoDB connection failed:", error);
        throw error;
      });
  }

  return connectionPromise;
}
