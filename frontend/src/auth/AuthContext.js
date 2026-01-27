import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiService } from '../api/apiClient';

const AuthContext = createContext(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('user');
    if (token && userData) {
      setUser(JSON.parse(userData));
    }
    setLoading(false);
  }, []);

  // Backend expects: email + mobile (no password!)
  const login = async (email, mobile) => {
  try {
    const data = await apiService.login(email, mobile);

    localStorage.setItem('token', data.access_token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user);

    return {
      success: true,
      user: data.user,   // ✅ THIS IS THE FIX
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
    };
  }
};


  // Backend expects: name, email, mobile, role
  const register = async (name, email, mobile, role = 'user') => {
    try {
      await apiService.register(name, email, mobile, role);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, register, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};