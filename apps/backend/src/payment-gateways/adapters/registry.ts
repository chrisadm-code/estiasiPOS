import type { PaymentGatewayAdapter } from './adapter';
import { cashfreeAdapter } from './cashfree.adapter';
import { stripeAdapter } from './stripe.adapter';
import { stripeTerminalAdapter } from './stripe-terminal.adapter';
import { vivaAdapter } from './viva.adapter';
import { vivaCloudTerminalAdapter } from './viva-cloud-terminal.adapter';
import { adyenAdapter } from './adyen.adapter';
import { nexiAdapter } from './nexi.adapter';
import { payoneTimTerminalAdapter } from './payone-tim-terminal.adapter';

// Add an adapter here and name it in catalog-data.ts. Nothing else changes.
const ADAPTERS: PaymentGatewayAdapter[] = [
  stripeAdapter,
  cashfreeAdapter,
  stripeTerminalAdapter,
  vivaAdapter,
  vivaCloudTerminalAdapter,
  adyenAdapter,
  nexiAdapter,
  payoneTimTerminalAdapter,
];
const BY_KEY = new Map(ADAPTERS.map((a) => [a.key, a]));

export const getAdapter = (key: string | null | undefined) =>
  key ? (BY_KEY.get(key) ?? null) : null;
export const listAdapters = () => ADAPTERS;
