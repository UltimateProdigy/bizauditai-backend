import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import dotenv from "dotenv";
import auditRouter from "./routes/audit";
import receiptsRouter from "./routes/receipts";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

// ── Middleware ──────────────────────────────────────────────
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  })
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Request logger (dev only)
if (process.env.NODE_ENV !== "production") {
  app.use((req: Request, _res: Response, next: NextFunction) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
    next();
  });
}

// ── Routes ──────────────────────────────────────────────────
app.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "BizAudit AI Backend",
    timestamp: new Date().toISOString(),
    env: {
      gemini: process.env.GEMINI_API_KEY ? "✅ configured" : "❌ missing",
      database: process.env.DATABASE_URL ? "✅ configured" : "❌ missing",
    },
  });
});

app.use("/api/audit", auditRouter);
app.use("/api/receipts", receiptsRouter);

// 404 handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Route not found" });
});

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: err.message || "Internal server error" });
});

// ── Start ────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log("\n🚀 ================================");
  console.log(`   BizAudit AI Backend`);
  console.log(`   http://localhost:${PORT}`);
  console.log("   ================================");
  console.log(
    `   Gemini API:  ${process.env.GEMINI_API_KEY ? "✅ Ready" : "❌ MISSING KEY"}`
  );
  console.log(
    `   Database:    ${process.env.DATABASE_URL ? "✅ Connected" : "❌ MISSING URL"}`
  );
  console.log("================================\n");
});
