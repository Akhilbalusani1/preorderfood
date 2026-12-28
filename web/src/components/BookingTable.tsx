import type { RestaurantBooking } from '@pof/shared';
import { dayAndTime, rupees, STATUS_LABEL } from '../lib/format.ts';

export const BookingTable = ({ bookings, label, showRestaurant }: { bookings: RestaurantBooking[]; label: string; showRestaurant?: boolean }) => (
  <div className="table-wrap" tabIndex={0} role="region" aria-label={label}>
    <table>
      <thead>
        <tr>
          <th>Booking</th>
          {showRestaurant && <th>Restaurant</th>}
          <th>Arrival</th>
          <th>Guest</th>
          <th className="num">People</th>
          <th>Status</th>
          <th className="num">Total</th>
        </tr>
      </thead>
      <tbody>
        {bookings.map((b) => (
          <tr key={b.id}>
            <td>{b.number}</td>
            {showRestaurant && <td>{b.restaurant.name}</td>}
            <td>{dayAndTime(b.arrivalAt)}</td>
            <td>{b.guest.name}</td>
            <td className="num">{b.party}</td>
            <td>
              <span className={`state state-${b.status}`}>{STATUS_LABEL[b.status]}</span>
            </td>
            <td className="num">{rupees(b.bill.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
