import React from 'react';
import { Outlet, Link } from 'react-router-dom';

export default function AuthLayout() {
  return (
    <div className="min-h-screen bg-[#F7F8FC] text-text-primary relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(50%_50%_at_15%_0%,rgba(99,102,241,0.12),transparent_55%),radial-gradient(35%_40%_at_90%_10%,rgba(59,130,246,0.10),transparent_60%)] pointer-events-none" />
      <div className="relative min-h-screen flex flex-col">
        <header className="px-4 sm:px-6 lg:px-8 py-5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-500 text-white flex items-center justify-center font-black shadow-md shadow-indigo-500/20">Q</div>
              <span className="text-lg font-extrabold tracking-tight text-text-primary">QueueLess</span>
            </Link>
            <Link to="/" className="text-sm font-medium text-text-muted hover:text-text-primary transition">Back to home</Link>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
          <div className="w-full max-w-md">
            <Outlet />
          </div>
        </main>

        <footer className="py-6 text-center text-xs text-text-muted px-4">
          <p>QueueLess &mdash; smart digital queue management</p>
        </footer>
      </div>
    </div>
  );
}
