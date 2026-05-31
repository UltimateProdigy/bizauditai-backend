import {
  GoogleGenerativeAI,
  HarmCategory,
  HarmBlockThreshold,
} from "@google/generative-ai";
import { AuditedReceipt } from "../types/receipt";
import { jsonrepair } from "jsonrepair";

import dotenv from "dotenv";
dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

const SYSTEM_PROMPT = `You are a financial auditing assistant specializing in Nigerian market receipts and invoices.
Analyze the provided receipt image, extract all data, and audit the mathematics carefully.

Audit rules:
1. For each item: verify quantity x unitPrice = totalPrice
2. calculatedTotal = sum of all item totalPrices + statedTax
3. If calculatedTotal !== statedTotal (by more than 1 unit), set auditPassed to false
4. Note specific overcharges or undercharges in auditNotes with item names and amounts in NGN
5. If the image is unclear or not a receipt, still return data with merchantName "Unknown" and explain in auditNotes
6. Always use NGN as currency even if the receipt shows another symbol — convert mentally or note it.
7. Keep item names and audit notes reasonably concise to fit constraints.`;

// JSON Schema definition for forced structured output
const receiptResponseSchema = {
  type: "object",
  properties: {
    merchantName: { type: "string", description: "Name of vendor/merchant" },
    date: { type: "string", description: "YYYY-MM-DD format, use today if not visible" },
    currency: { type: "string", description: "Always 'NGN'" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          quantity: { type: "number" },
          unitPrice: { type: "number" },
          totalPrice: { type: "number" },
        },
        required: ["name", "quantity", "unitPrice", "totalPrice"],
      },
    },
    statedSubtotal: { type: "number" },
    statedTax: { type: "number" },
    statedTotal: { type: "number" },
    calculatedTotal: { type: "number" },
    auditPassed: { type: "boolean" },
    auditNotes: { type: "string", description: "Describe any math errors or validations found." },
  },
  required: [
    "merchantName",
    "date",
    "currency",
    "items",
    "statedSubtotal",
    "statedTax",
    "statedTotal",
    "calculatedTotal",
    "auditPassed",
    "auditNotes",
  ],
};

export async function analyzeReceiptWithGemini(
  imageBase64: string,
  mimeType: string
): Promise<AuditedReceipt> {
  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    safetySettings: [
      {
        category: HarmCategory.HARM_CATEGORY_HARASSMENT,
        threshold: HarmBlockThreshold.BLOCK_NONE,
      },
      {
        category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
        threshold: HarmBlockThreshold.BLOCK_NONE,
      },
    ],
    generationConfig: {
      temperature: 0.1,
      topP: 0.8,
      maxOutputTokens: 2048,
      responseMimeType: "application/json", // Enforces strict JSON mode
      responseSchema: receiptResponseSchema as any, // Cast to any to cleanly bypass tight version checking variations
    },
  });

  const imagePart = {
    inlineData: {
      data: imageBase64,
      mimeType: mimeType as "image/jpeg" | "image/png" | "image/webp",
    },
  };

  const result = await model.generateContent([SYSTEM_PROMPT, imagePart]);
  const response = await result.response;
  const text = response.text();

  let cleaned = text.trim();

  // Strip fallback markdown code fences if they are ever accidentally appended
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.replace(/^```json\s*/i, "").replace(/\s*```$/i, "");
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```\s*/i, "").replace(/\s*```$/i, "");
  }

  let parsed: any;
  try {
    // Attempt standard parse
    parsed = JSON.parse(cleaned);
  } catch (initialError) {
    console.warn("Standard JSON parse failed. Attempting structural repair...", initialError);
    try {
      // Defensive repair if the stream cut off early
      const repaired = jsonrepair(cleaned);
      parsed = JSON.parse(repaired);
    } catch (repairError) {
      throw new Error(
        "Gemini returned unrecoverable invalid JSON. Raw snippet: " + cleaned.slice(0, 200)
      );
    }
  }

  // Map and guarantee all schema keys fallback safely to type defaults
  return {
    merchantName: parsed.merchantName || "Unknown Merchant",
    date: parsed.date || new Date().toISOString().split("T")[0],
    currency: parsed.currency || "NGN",
    items: parsed.items || [],
    statedSubtotal: parsed.statedSubtotal ?? 0,
    statedTax: parsed.statedTax ?? 0,
    statedTotal: parsed.statedTotal ?? 0,
    calculatedTotal: parsed.calculatedTotal ?? 0,
    auditPassed: parsed.auditPassed ?? true,
    auditNotes: parsed.auditNotes || "No notes available.",
  };
}