import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import { useAuth } from '../../context/AuthContext';
import { loadActiveMemberships, isPlatformAdmin, hasAllowedMembership } from '../../utils/workspaceResolver';

vi.mock('../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));
vi.mock('../../utils/workspaceResolver', () => ({
  loadActiveMemberships: vi.fn(() => Promise.resolve([])),
  isPlatformAdmin: vi.fn(() => false),
  hasAllowedMembership: vi.fn(() => false),
}));

function Dashboard() {
  return <div data-testid="dashboard">Dashboard Content</div>;
}

function renderProtected({ user, isAuthenticated, loading, props, path = '/protected' }) {
  ;(useAuth).mockReturnValue({ user, token: user ? 'tok' : null, loading, isAuthenticated });
  loadActiveMemberships.mockResolvedValue([]);
  isPlatformAdmin.mockReturnValue(false);
  hasAllowedMembership.mockReturnValue(false);

  const Wrapper = ({ children }) => (
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path={path}
          element={
            <ProtectedRoute {...props}>
              <Dashboard />
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );

  return render(<Wrapper />);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

describe('ProtectedRoute', () => {
  it('renders children when authenticated and role allowed', () => {
    renderProtected({
      user: { role: 'CUSTOMER', _id: 'u1' },
      isAuthenticated: true,
      loading: false,
      props: { allowedRoles: ['CUSTOMER'] },
    });
    expect(screen.getByTestId('dashboard')).toBeInTheDocument();
  });

  it('navigates to /login when not authenticated', () => {
    renderProtected({
      user: null,
      isAuthenticated: false,
      loading: false,
      props: { allowedRoles: ['CUSTOMER'] },
    });
    expect(screen.queryByTestId('dashboard')).not.toBeInTheDocument();
  });

  it('navigates to /unauthorized when role not allowed', () => {
    renderProtected({
      user: { role: 'CUSTOMER', _id: 'u2' },
      isAuthenticated: true,
      loading: false,
      props: { allowedRoles: ['STAFF'] },
    });
    expect(screen.queryByTestId('dashboard')).not.toBeInTheDocument();
  });

  it('shows loading state while loading', () => {
    renderProtected({
      user: null,
      isAuthenticated: false,
      loading: true,
      props: { allowedRoles: ['CUSTOMER'] },
    });
    expect(screen.getByText(/Verifying your session/)).toBeInTheDocument();
  });

  it('redirects to change-password when mustChangePassword and not on that page', () => {
    renderProtected({
      user: { role: 'STAFF', _id: 'u3', mustChangePassword: true },
      isAuthenticated: true,
      loading: false,
      props: { allowedRoles: ['STAFF'] },
      path: '/staff/dashboard',
    });
    expect(screen.queryByTestId('dashboard')).not.toBeInTheDocument();
  });
});
