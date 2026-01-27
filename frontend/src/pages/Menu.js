import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { apiService } from '../api/apiClient';
import './Menu.css';

const Menu = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [menu, setMenu] = useState([]);
  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cart, setCart] = useState([]);

  useEffect(() => {
    loadMenu();
  }, [id]);

  const loadMenu = async () => {
    try {
      const data = await apiService.getMenu(id);
      setMenu(data);
      // You might want to fetch restaurant details separately if needed
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const addToCart = (item) => {
    const existing = cart.find((c) => c.item_id === item.id);
    if (existing) {
      setCart(cart.map((c) => 
        c.item_id === item.id ? { ...c, quantity: c.quantity + 1 } : c
      ));
    } else {
      setCart([...cart, { 
        item_id: item.id, 
        name: item.name, 
        price: item.price, 
        quantity: 1 
      }]);
    }
  };

  const goToCart = () => {
    // Pass cart and restaurant ID to cart page
    navigate('/cart', { state: { cart, restaurantId: id } });
  };

  if (loading) return <div className="loading">Loading menu...</div>;
  if (error) return <div className="error">{error}</div>;

  return (
    <div className="menu-container">
      <button onClick={() => navigate('/restaurants')} className="back-button">
        ← Back to Restaurants
      </button>
      <h2>Menu</h2>
      {cart.length > 0 && (
        <button onClick={goToCart} className="cart-button">
          View Cart ({cart.length})
        </button>
      )}
      <div className="menu-grid">
        {menu.map((item) => (
          <div key={item.id} className="menu-item">
            <h3>{item.name}</h3>
            <p className="description">{item.description}</p>
            <p className="price">${Number(item.price).toFixed(2)}</p>
            <button onClick={() => addToCart(item)}>Add to Cart</button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Menu;