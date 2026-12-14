export type PaymentProviderKind =
  | "paytrail"
  | "paytrail_mock"
  | "epassi"
  | "epassi_mock";

export interface PaymentSplitItem {
  id: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  vatRateBps: number;
  merchantId: string;
  productCode: string;
  category: "ticket" | "catering_food" | "catering_alcohol" | "coop_fee" | "season_pass";
}

export interface PaymentInitRequest {
  transactionId: string;
  orderId: string;
  orderNumber: string;
  amountCents: number;
  currency: "EUR";
  customerEmail: string;
  locale: "fi" | "sv" | "en";
  items: PaymentSplitItem[];
  successUrl: string;
  cancelUrl: string;
  callbackUrl: string;
}

export interface PaymentInitResult {
  provider: PaymentProviderKind;
  externalTxId: string;
  redirectUrl: string;
}
