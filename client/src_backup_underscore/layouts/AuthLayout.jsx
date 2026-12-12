import React from 'react';
import { Outlet } from 'react-router-dom';
import { Zap } from 'lucide-react';

/**
 * AuthLayout — clean centered shell for login/register pages (light theme).
 */
export default function AuthLayout() {
  return (
    <div className="min-h-screen bg-bg-primary flex flex-col">
      {/* Brand Mark */}
      <div className="mx-auto max-w-md pb-8 text-center">
        {/* Brand Mark */}
        <div className="mb-6 flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-accent-primary via-accent-secondary to-text-text-secondary/20 flex items-center justify-center shadow-md shadow-accent-primary/10 mb-3">
            <Zap className="w-7 h-7 text-accent-primary" />
          </div>
          <h1 className="text-3xl font-extrabold text-text-primary tracking-tight">QueueLess</h1>
          <p className="text-text-muted mt-1">Join the queue. Not the crowd.</p>
        </div>
      </div>

      {/* Auth Content Slot */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-10">
        <Outlet />
      </div>

      {/* Footer */}
      <footer className="py-6 text-center text-xs text-text-muted">
        &copy; {new Date().getFullYear()} QueueLess. All rights reserved.
      </footer>
    </div>
  );
}