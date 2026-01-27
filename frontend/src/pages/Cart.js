import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiService } from '../api/apiClient';
import './Cart.css';

const Cart = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const [cart, setCart] = useState(location.state?.cart || []);
  const [restaurantId] = useState(location.state?.restaurantId || null);
  const [arrivalTime, setArrivalTime] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const removeFromCart = (itemId) => {
    setCart((prev) => prev.filter((item) => item.item_id !== itemId));
  };

  const updateQuantity = (itemId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.item_id === itemId) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const totalAmount = cart.reduce(
    (sum, item) => sum + Number(item.price) * Number(item.quantity),
    0
  );

  const createOrder = async () => {
    if (!arrivalTime || !restaurantId || cart.length === 0) {
      setError('Please complete all order details');
      return;
    }

    // ✅ FRONTEND TIME VALIDATION (CRITICAL)
    const selectedTime = new Date(arrivalTime);
    const now = new Date();

    if (selectedTime <= now) {
      setError('Arrival time must be in the future');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const payload = {
        restaurant_id: Number(restaurantId),
        arrival_time: selectedTime.toISOString(), // timezone-safe
        items: cart.map((item) => ({
          menu_item_id: Number(item.item_id),
          quantity: Number(item.quantity),
        })),
      };

      console.log('ORDER PAYLOAD:', payload);

      const response = await apiService.createOrder(payload);

      navigate('/order-confirmation', {
        state: {
          orderId: response.order_id,
          totalAmount,
        },
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (cart.length === 0) {
    return (
      <div className="cart-empty">
        <p>Your cart is empty</p>
        <button onClick={() => navigate('/restaurants')}>
          Browse Restaurants
        </button>
      </div>
    );
  }

  return (
    <div className="cart-container">
      <h2>Your Cart</h2>

      {error && <div className="error-message">{error}</div>}

      <div className="cart-items">
        {cart.map((item) => (
          <div key={item.item_id} className="cart-item">
            <div>
              <h3>{item.name}</h3>
              <p>₹{Number(item.price).toFixed(2)}</p>
              <p>
                Subtotal: ₹
                {(Number(item.price) * Number(item.quantity)).toFixed(2)}
              </p>
            </div>

            <div className="quantity-controls">
              <button onClick={() => updateQuantity(item.item_id, -1)}>-</button>
              <span>{item.quantity}</span>
              <button onClick={() => updateQuantity(item.item_id, 1)}>+</button>
              <button onClick={() => removeFromCart(item.item_id)}>
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="cart-total">
        <h3>Total: ₹{totalAmount.toFixed(2)}</h3>
      </div>

      <div className="arrival-time">
        <label>Arrival Time</label>
        <input
          type="datetime-local"
          value={arrivalTime}
          onChange={(e) => setArrivalTime(e.target.value)}
        />
      </div>

      <button
        onClick={createOrder}
        disabled={loading}
        className="place-order-button"
      >
        {loading ? 'Creating Order…' : 'Place Order'}
      </button>
    </div>
  );
};

export default Cart;
