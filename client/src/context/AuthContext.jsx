import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem('queueless_token'));
  const [user, setUser] = useState(() => {
    if (!localStorage.getItem('queueless_token')) return null;
    try {
      const stored = localStorage.getItem('queueless_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => Boolean(token));

  // Persist token and user in synchronized storage
  const saveAuth = useCallback((newToken, newUser) => {
    if (newToken) {
      localStorage.setItem('queueless_token', newToken);
      setToken(newToken);
    } else {
      localStorage.removeItem('queueless_token');
      setToken(null);
    }

    if (newUser) {
      localStorage.setItem('queueless_user', JSON.stringify(newUser));
      setUser(newUser);
    } else if (newToken === null) {
      localStorage.removeItem('queueless_user');
      setUser(null);
    }
  }, []);

  // Fetch current user profile using stored token
  const fetchUser = useCallback(async () => {
    const currentToken = localStorage.getItem('queueless_token');
    if (!currentToken) {
      localStorage.removeItem('queueless_user');
      return;
    }
    try {
      const res = await api.get('/auth/me');
      const freshUser = res.data?.user;
      if (freshUser) {
        setUser(freshUser);
        localStorage.setItem('queueless_user', JSON.stringify(freshUser));
      }
    } catch (err) {
      // Only clear credentials if the server explicitly rejected the token
      if (err.status === 401 || err.status === 403) {
        console.warn('[Auth] Session expired or invalid token (401/403), clearing auth state.');
        localStorage.removeItem('queueless_token');
        localStorage.removeItem('queueless_user');
        localStorage.removeItem('queueless_tenant_id');
        localStorage.removeItem('queueless_workspace');
        localStorage.removeItem('queueless_workspace_membership_id');
        setToken(null);
        setUser(null);
      } else {
        console.warn('[Auth] Network or server error during session validation, keeping cached profile:', err.message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  // Session expired anywhere in the app (e.g. 401 on another tab/device):
  // clear local auth state so the user lands on the login screen (L-10).
  useEffect(() => {
    const onAuthExpired = () => {
      saveAuth(null, null);
    };
    window.addEventListener('queueless-auth-expired', onAuthExpired);
    return () => {
      window.removeEventListener('queueless-auth-expired', onAuthExpired);
    };
  }, [saveAuth]);

  // Register new user
  const register = async ({ name, email, password, phone, role }) => {
    const res = await api.post('/auth/register', { name, email, password, phone, role });
    const authData = res.data;
    saveAuth(authData.token, authData.user);
    return authData;
  };

  // Login
  const login = async ({ email, password, role }) => {
    const res = await api.post('/auth/login', { email, password, ...(role ? { role } : {}) });
    const authData = res.data;
    saveAuth(authData.token, authData.user);
    return authData;
  };

  // Change password (first-login or self-service)
  const changePassword = async ({ currentPassword, newPassword }) => {
    const res = await api.post('/auth/change-password', {
      currentPassword,
      newPassword,
    });
    const authData = res.data;
    if (authData.token) {
      saveAuth(authData.token, authData.user);
    }
    return authData;
  };

  // Logout
  const logout = useCallback(() => {
    const currentToken = localStorage.getItem('queueless_token') || token;
    if (currentToken) {
      void api.post('/auth/logout', {}, {
        headers: { Authorization: `Bearer ${currentToken}` },
      }).catch(() => { });
    }
    saveAuth(null, null);
    localStorage.removeItem('queueless_tenant_id');
    localStorage.removeItem('queueless_workspace');
    localStorage.removeItem('queueless_workspace_membership_id');
    localStorage.removeItem('queueless_active_ticket');
  }, [saveAuth, token]);

  // Update profile
  const updateProfile = async (updates) => {
    const res = await api.put('/auth/profile', updates);
    const updatedUser = res.data?.user;
    if (updatedUser) {
      setUser(updatedUser);
      localStorage.setItem('queueless_user', JSON.stringify(updatedUser));
    }
    return res.data;
  };

  const value = {
    user,
    token,
    loading,
    isAuthenticated: !!user,
    register,
    login,
    changePassword,
    logout,
    updateProfile,
    fetchUser,
    refreshAuth: fetchUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
