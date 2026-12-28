import { randomBytes } from 'node:crypto';

/**
 * Boundary for a future payment provider. A real provider would also need webhook
 * handling and a pending state; neither is pretended here.
 */
export interface DepositGateway {
  collect(input: { bookingNumber: string; amount: number }): Promise<{ reference: string }>;
  giveBack(input: { reference: string; amount: number }): Promise<void>;
}

/** The only implementation. No money moves and no provider is contacted. */
export const simulatedDeposits: DepositGateway = {
  collect: async () => ({ reference: `SIM-${randomBytes(6).toString('hex')}` }),
  giveBack: async () => {},
};
