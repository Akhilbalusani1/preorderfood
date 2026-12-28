import type { Bill as BillType, DepositStatus, OrderLine } from '@pof/shared';
import { rupees } from '../lib/format.ts';

const DEPOSIT: Record<DepositStatus, string> = {
  simulated_paid: 'Deposit, simulated',
  simulated_returned: 'Deposit returned, simulated',
  simulated_kept: 'Deposit kept by the kitchen, simulated',
};

export const BillLines = ({ lines }: { lines: OrderLine[] }) => (
  <ul className="bill-lines">
    {lines.map((line) => (
      <li key={line.itemId}>
        <span className="qty">{line.quantity} ×</span>
        <span>{line.name}</span>
        <span className="amount">{rupees(line.lineTotal)}</span>
      </li>
    ))}
  </ul>
);

export function Bill({ bill, deposit = 'simulated_paid' }: { bill: BillType; deposit?: DepositStatus }) {
  const settled = deposit !== 'simulated_paid';
  return (
    <dl className="bill">
      <div>
        <dt>Food</dt>
        <dd>{rupees(bill.subtotal)}</dd>
      </div>
      <div>
        <dt>Tax, {bill.taxRateBps / 100}%</dt>
        <dd>{rupees(bill.tax)}</dd>
      </div>
      <div className="bill-total">
        <dt>Total</dt>
        <dd>{rupees(bill.total)}</dd>
      </div>
      <div>
        <dt>{DEPOSIT[deposit]}</dt>
        <dd>{rupees(bill.deposit)}</dd>
      </div>
      {!settled && (
        <div>
          <dt>Due at the counter</dt>
          <dd>{rupees(bill.balance)}</dd>
        </div>
      )}
    </dl>
  );
}
