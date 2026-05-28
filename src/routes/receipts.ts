import { Router, Request, Response, NextFunction } from "express";
import { prisma } from "../lib/prisma";
import { AuditedReceipt } from "../types/receipt";

const router = Router();

// POST /api/receipts — Save an audited receipt
router.post(
  "/",
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const {
        auditData,
        imageBase64,
        userId,
      }: {
        auditData: AuditedReceipt;
        imageBase64?: string;
        userId: string;
      } = req.body;

      if (!auditData || !userId) {
        res.status(400).json({ error: "Missing auditData or userId" });
        return;
      }

      // Upsert demo user (replace with real auth in production)
      await prisma.user.upsert({
        where: { id: userId },
        update: {},
        create: {
          id: userId,
          email: `${userId}@bizaudit.demo`,
          name: "Demo Trader",
        },
      });

      const receipt = await prisma.receipt.create({
        data: {
          userId,
          merchantName: auditData.merchantName || "Unknown Merchant",
          date: auditData.date ? new Date(auditData.date) : new Date(),
          statedTotal: auditData.statedTotal ?? 0,
          calculatedTotal: auditData.calculatedTotal ?? 0,
          auditPassed: auditData.auditPassed ?? true,
          auditNotes: auditData.auditNotes ?? "",
          imageUrl: imageBase64 ?? null,
          items: {
            create: (auditData.items ?? []).map((item) => ({
              name: item.name,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalPrice: item.totalPrice,
            })),
          },
        },
        include: { items: true },
      });

      console.log(`💾 Receipt saved: ${receipt.id} for user ${userId}`);
      res.json({ success: true, receipt });
    } catch (err) {
      console.error("Save receipt error:", err);
      res.status(500).json({ error: "Failed to save receipt." });
    }
  }
);

// GET /api/receipts?userId=xxx — Get all receipts with stats
router.get(
  "/",
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const { userId } = req.query;

      if (!userId || typeof userId !== "string") {
        res.status(400).json({ error: "userId query param is required" });
        return;
      }

      const receipts = await prisma.receipt.findMany({
        where: { userId },
        include: { items: true },
        orderBy: { createdAt: "desc" },
      });

      const totalSpent = receipts.reduce((sum, r) => sum + r.statedTotal, 0);
      const failedAudits = receipts.filter((r) => !r.auditPassed).length;

      const now = new Date();
      const thisMonthReceipts = receipts.filter((r) => {
        const d = new Date(r.createdAt);
        return (
          d.getMonth() === now.getMonth() &&
          d.getFullYear() === now.getFullYear()
        );
      });
      const monthlySpend = thisMonthReceipts.reduce(
        (sum, r) => sum + r.statedTotal,
        0
      );

      res.json({
        success: true,
        receipts,
        stats: {
          totalSpent,
          failedAudits,
          monthlySpend,
          total: receipts.length,
        },
      });
    } catch (err) {
      console.error("Fetch receipts error:", err);
      res.status(500).json({ error: "Failed to fetch receipts." });
    }
  }
);

// GET /api/receipts/:id — Get single receipt
router.get(
  "/:id",
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      const receipt = await prisma.receipt.findUnique({
        where: { id: req.params.id },
        include: { items: true },
      });

      if (!receipt) {
        res.status(404).json({ error: "Receipt not found" });
        return;
      }

      res.json({ success: true, receipt });
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch receipt." });
    }
  }
);

// DELETE /api/receipts/:id
router.delete(
  "/:id",
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      await prisma.receipt.delete({ where: { id: req.params.id } });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: "Failed to delete receipt." });
    }
  }
);

export default router;
