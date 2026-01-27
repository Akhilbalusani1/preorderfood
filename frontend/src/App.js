import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import RestaurantList from './pages/RestaurantList';
import Menu from './pages/Menu';
import Cart from './pages/Cart';
import OrderConfirmation from './pages/OrderConfirmation';
import './App.css';
import AdminAddRestaurant from './pages/AdminAddRestaurant';
import AddMenuItem from './pages/AddMenuItem';


function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route
            path="/restaurants"
            element={
              <ProtectedRoute>
                <RestaurantList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/menu/:id"
            element={
              <ProtectedRoute>
                <Menu />
              </ProtectedRoute>
            }
          />
          <Route
            path="/cart"
            element={
              <ProtectedRoute>
                <Cart />
              </ProtectedRoute>
            }
          />
          <Route path="/admin/restaurants" element={<AdminAddRestaurant />} />

          <Route
            path="/order-confirmation"
            element={
              <ProtectedRoute>
                <OrderConfirmation />
              </ProtectedRoute>
            }
          />
          {/* <Route
  path="/order-confirmation"
  element={<OrderConfirmation />}
/> */}
          <Route path="/restaurants/:restaurantId/add-menu" element={<AddMenuItem />} />

          <Route path="/" element={<Navigate to="/restaurants" />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;