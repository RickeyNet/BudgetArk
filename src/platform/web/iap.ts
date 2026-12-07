/**
 * BudgetArk - In-app purchase stand-in (desktop / web)
 * File: src/platform/web/iap.ts
 *
 * `expo-iap` talks to the App Store and Play Billing; neither exists on a
 * desktop. The desktop sheet (components/TipJarModal.web.tsx) offers outside
 * payment pages and never calls this; the stand-in only keeps the module
 * graph loadable if anything else imports expo-iap: the hook reports a store
 * that never connects and offers no products, so no purchase can start.
 */

export const ErrorCode = {
  UserCancelled: "user-cancelled",
} as const;

export type Product = {
  id: string;
  displayPrice?: string;
  title?: string;
};

type Purchase = {
  productId: string;
  purchaseState: string;
};

type UseIAPOptions = {
  onPurchaseSuccess?: (purchase: Purchase) => void | Promise<void>;
  onPurchaseError?: (error: { code: string; message?: string }) => void;
};

const unsupported = async (): Promise<never> => {
  throw new Error("In-app purchases are not available on desktop");
};

const noProducts: Product[] = [];
const noPurchases: Purchase[] = [];

export const useIAP = (_options?: UseIAPOptions) => ({
  connected: false,
  products: noProducts,
  availablePurchases: noPurchases,
  fetchProducts: unsupported as (request: unknown) => Promise<void>,
  getAvailablePurchases: unsupported as (request?: unknown) => Promise<void>,
  requestPurchase: unsupported as (request: unknown) => Promise<void>,
  finishTransaction: unsupported as (request: unknown) => Promise<void>,
});
