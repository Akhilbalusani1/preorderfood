import type { Bill as BillType, BookingLine, DepositStatus } from '@pof/shared';
import { rupees } from '../lib/format.ts';

const DEPOSIT: Record<DepositStatus, string> = {
  simulated_paid: 'Advance, simulated',
  simulated_returned: 'Advance returned, simulated',
  simulated_kept: 'Advance kept by the restaurant, simulated',
};

export const BillLines = ({ lines }: { lines: BookingLine[] }) => (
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
          <dt>Pay at the table</dt>
          <dd>{rupees(bill.balance)}</dd>
        </div>
      )}
    </dl>
  );
}
