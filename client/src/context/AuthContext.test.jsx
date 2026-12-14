import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AuthProvider, useAuth } from './AuthContext';
import api from '../api/client';

vi.mock('../api/client', () => ({
  default: {
    post: vi.fn(),
    get: vi.fn(),
    put: vi.fn(),
  },
}));

const mockedApi = api;

function TestComponent() {
  const { user, token, isAuthenticated, login, logout, register } = useAuth();
  return (
    <div>
      <span data-testid="isAuthenticated">{String(isAuthenticated)}</span>
      <span data-testid="userName">{user?.name ?? ''}</span>
      <button data-testid="loginBtn" onClick={() => login({ email: 'a@b.c', password: 'p', role: 'CUSTOMER' })}>Login</button>
      <button data-testid="logoutBtn" onClick={logout}>Logout</button>
      <button data-testid="registerBtn" onClick={() => register({ name: 'X', email: 'x@y.z', password: 'p', phone: '', role: 'CUSTOMER' })}>Register</button>
    </div>
  );
}

function wrapper({ children }) {
  return <AuthProvider>{children}</AuthProvider>;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  mockedApi.post.mockReset();
  mockedApi.get.mockReset();
  mockedApi.put.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

describe('AuthContext', () => {
  it('starts unauthenticated with no token', () => {
    render(<TestComponent />, { wrapper });
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('false');
  });

  it('login sets authenticated state and stores token', async () => {
    mockedApi.post.mockResolvedValue({ data: { token: 'abc123', user: { name: 'Alice', email: 'a@b.c', role: 'CUSTOMER' } } });
    render(<TestComponent />, { wrapper });
    fireEvent.click(screen.getByTestId('loginBtn'));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('true');
    expect(screen.getByTestId('userName').textContent).toBe('Alice');
    expect(localStorage.getItem('queueless_token')).toBe('abc123');
    expect(mockedApi.post).toHaveBeenCalledWith('/auth/login', { email: 'a@b.c', password: 'p', role: 'CUSTOMER' });
  });

  it('register creates account and authenticates', async () => {
    mockedApi.post.mockResolvedValue({ data: { token: 'tok456', user: { name: 'Bob', email: 'b@c.d', role: 'CUSTOMER' } } });
    render(<TestComponent />, { wrapper });
    fireEvent.click(screen.getByTestId('registerBtn'));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('true');
    expect(mockedApi.post).toHaveBeenCalledWith('/auth/register', { name: 'X', email: 'x@y.z', password: 'p', phone: '', role: 'CUSTOMER' });
  });

  it('logout clears authentication', async () => {
    mockedApi.post
      .mockResolvedValueOnce({ data: { token: 'tok', user: { name: 'Carol', role: 'STAFF' } } })
      .mockResolvedValueOnce({});
    render(<TestComponent />, { wrapper });
    fireEvent.click(screen.getByTestId('loginBtn'));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('true');
    fireEvent.click(screen.getByTestId('logoutBtn'));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('false');
    expect(localStorage.getItem('queueless_token')).toBeNull();
  });
});
