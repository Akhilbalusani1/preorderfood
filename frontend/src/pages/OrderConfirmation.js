import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiService } from '../api/apiClient';
import './OrderConfirmation.css';

const OrderConfirmation = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const orderId = location.state?.orderId;
  const [totalAmount] = useState(
    Number(location.state?.totalAmount || 0)
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [paid, setPaid] = useState(false);

  // Guard: direct access / refresh
  if (!orderId) {
    navigate('/restaurants');
    return null;
  }

  const handlePayment = async () => {
    setLoading(true);
    setError('');

    try {
      const advanceAmount = totalAmount * 0.3;
      await apiService.payAdvance(orderId, advanceAmount);
      setPaid(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (paid) {
    return (
      <div className="confirmation-success">
        <h2>Order Confirmed!</h2>
        <p>Your order has been placed successfully.</p>
        <p>Order ID: {orderId}</p>
        <button onClick={() => navigate('/restaurants')}>
          Back to Restaurants
        </button>
      </div>
    );
  }

  return (
    <div className="order-confirmation">
      <h2>Order Confirmation</h2>

      {error && <div className="error-message">{error}</div>}

      <p>Order ID: {orderId}</p>
      <p>Total Amount: ${totalAmount.toFixed(2)}</p>
      <p>
        Advance Payment Required: $
        {(totalAmount * 0.3).toFixed(2)} (30%)
      </p>

      <button onClick={handlePayment} disabled={loading}>
        {loading ? 'Processing Payment...' : 'Pay Advance'}
      </button>
    </div>
  );
};

export default OrderConfirmation;
