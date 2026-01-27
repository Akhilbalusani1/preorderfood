import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiService } from '../api/apiClient';
import './RestaurantList.css';
import { useAuth } from '../auth/AuthContext';

const RestaurantList = () => {
  const { user } = useAuth(); // 👈 move hook here
  const navigate = useNavigate();

  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadRestaurants();
  }, []);

  const loadRestaurants = async () => {
    try {
      const data = await apiService.getRestaurants();
      setRestaurants(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="loading">Loading restaurants...</div>;
  if (error) return <div className="error">{error}</div>;

  return (
    <div className="restaurant-list">
      <h2>Restaurants</h2>

      <div className="restaurant-grid">
        {restaurants.map((restaurant) => (
          <div
            key={restaurant.id}
            className="restaurant-card"
            onClick={() => navigate(`/menu/${restaurant.id}`)}
          >
            <h3>{restaurant.name}</h3>

            {(user?.role === "admin" || user?.role === "restaurant") && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/restaurants/${restaurant.id}/add-menu`);
                }}
              >
                Add Menu
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default RestaurantList;
