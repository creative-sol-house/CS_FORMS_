import dns from "node:dns/promises";
dns.setServers(["1.1.1.1", "8.8.8.8"]);
import mongoose from "mongoose";


const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) throw new Error("MONGODB_URI missing");

const uri: string = MONGODB_URI;

let cached = (global as any).mongoose || { conn: null, promise: null };

export async function connectDB() {
  if (cached.conn && mongoose.connection.readyState === 1) return cached.conn;

  if (!cached.promise) {
    cached.promise = mongoose.connect(uri, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 8000, // give up finding a server after 8s
      connectTimeoutMS: 8000,         // TCP/TLS connect
      socketTimeoutMS: 20000,         // a single query can't hang the function
      maxIdleTimeMS: 60000,           // drop idle sockets on a frozen serverless instance
      maxPoolSize: 5,                 // serverless: few connections per instance
      family: 4,
    } as any);
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    // Don't keep a failed connection attempt cached forever; retry on the next request
    cached.promise = null;
    throw err;
  }
  (global as any).mongoose = cached;
  return cached.conn;
}