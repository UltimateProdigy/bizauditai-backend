export interface AuditedReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface AuditedReceipt {
  merchantName: string;
  date: string;
  currency: string;
  items: AuditedReceiptItem[];
  statedSubtotal: number;
  statedTax: number;
  statedTotal: number;
  calculatedTotal: number;
  auditPassed: boolean;
  auditNotes: string;
}
