import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import { analyzeReceiptWithGemini } from "../lib/gemini";

const router = Router();

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 }, // 4MB
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/jpg"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPG and PNG files are accepted."));
    }
  },
});

router.post(
  "/",
  upload.single("receipt"),
  async (req: Request, res: Response, _next: NextFunction): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ error: "No image file provided." });
        return;
      }

      const base64Image = req.file.buffer.toString("base64");
      const mimeType = req.file.mimetype;

      console.log(
        `📸 Processing receipt: ${req.file.originalname} (${(req.file.size / 1024).toFixed(1)}KB)`
      );

      const auditResult = await analyzeReceiptWithGemini(base64Image, mimeType);

      console.log(
        `✅ Audit complete: ${auditResult.merchantName} — ${auditResult.auditPassed ? "PASSED" : "FAILED"}`
      );

      res.json({
        success: true,
        data: auditResult,
        imageBase64: `data:${mimeType};base64,${base64Image}`,
      });
    } catch (err: unknown) {
      console.error("Gemini audit error:", err);
      const message =
        err instanceof Error ? err.message : "Unknown error occurred";

      if (
        message.includes("rate limit") ||
        message.includes("quota") ||
        message.includes("429") ||
        message.toLowerCase().includes("resource exhausted")
      ) {
        res.status(429).json({
          error:
            "Our AI reader is busy right now. Please wait a moment and try again.",
        });
        return;
      }

      res.status(500).json({
        error:
          "Could not read receipt clearly. Please check the image quality and try again.",
        details:
          process.env.NODE_ENV === "development" ? message : undefined,
      });
    }
  }
);

export default router;
