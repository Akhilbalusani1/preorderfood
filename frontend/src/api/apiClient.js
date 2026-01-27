import axios from 'axios';

// Environment configuration
const API_BASE_URL = process.env.REACT_APP_API_BASE_URL || 'http://localhost:8000';

// Create axios instance with default config
const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
axiosInstance.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor to handle errors
axiosInstance.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
      return Promise.reject(new Error('Session expired. Please login again.'));
    }
    if (error.response?.status === 403) {
      return Promise.reject(new Error('Access denied.'));
    }
    const message = error.response?.data?.detail || error.message || 'Request failed';
    return Promise.reject(new Error(message));
  }
);

export const apiService = {
  register: (name, email, mobile, role = 'user') => 
    axiosInstance.post('/auth/register', { name, email, mobile, role }),

  login: (email, mobile) => 
    axiosInstance.post('/auth/login', { email, mobile }),

  getRestaurants: () => 
    axiosInstance.get('/restaurants'),

  // ✅ THIS WAS MISSING
  createRestaurant: (restaurantData) =>
    axiosInstance.post('/restaurants', restaurantData),

  // POST /restaurants/{id}/menu
 createMenuItem: (restaurantId, menuData) =>
    axiosInstance.post(`/restaurants/${restaurantId}/menu`, menuData),


  getMenu: (restaurantId) => 
    axiosInstance.get(`/restaurants/${restaurantId}/menu`),

  createOrder: (orderData) => 
    axiosInstance.post('/orders', orderData),

  payAdvance: (orderId) =>
  axiosInstance.post(`/orders/${orderId}/pay`),

  getMyOrders: () => 
    axiosInstance.get('/orders/my'),
};
