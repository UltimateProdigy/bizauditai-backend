import {
  GoogleGenerativeAI,
  HarmCategory,
  HarmBlockThreshold,
} from "@google/generative-ai";
import { AuditedReceipt } from "../types/receipt";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

const SYSTEM_PROMPT = `You are a financial auditing assistant specializing in Nigerian market receipts and invoices.
Analyze the provided receipt image and extract all data. Then audit the mathematics carefully.

You MUST respond with ONLY a valid JSON object — no markdown, no backticks, no preamble, no explanation.
The JSON must exactly match this structure:

{
  "merchantName": "String - name of vendor/merchant",
  "date": "YYYY-MM-DD format, use today if not visible",
  "currency": "NGN",
  "items": [
    { "name": "String", "quantity": 1, "unitPrice": 0.0, "totalPrice": 0.0 }
  ],
  "statedSubtotal": 0.0,
  "statedTax": 0.0,
  "statedTotal": 0.0,
  "calculatedTotal": 0.0,
  "auditPassed": true,
  "auditNotes": "Describe any math errors found, e.g. overcharges, wrong tax calc. If all correct, write: All calculations verified correct."
}

Audit rules:
1. For each item: verify quantity x unitPrice = totalPrice
2. calculatedTotal = sum of all item totalPrices + statedTax
3. If calculatedTotal !== statedTotal (by more than 1 unit), set auditPassed to false
4. Note specific overcharges or undercharges in auditNotes with item names and amounts in NGN
5. If the image is unclear or not a receipt, still return valid JSON with merchantName "Unknown" and explain in auditNotes
6. Always use NGN as currency even if the receipt shows another symbol — convert mentally or note it

Return ONLY the JSON object. Nothing else.`;

export async function analyzeReceiptWithGemini(
  imageBase64: string,
  mimeType: string
): Promise<AuditedReceipt> {
  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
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

  // Strip any accidental markdown code fences
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    const parsed: AuditedReceipt = JSON.parse(cleaned);
    // Ensure required fields have defaults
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
  } catch {
    throw new Error(
      "Gemini returned invalid JSON. Please try again. Raw: " +
        cleaned.slice(0, 200)
    );
  }
}
