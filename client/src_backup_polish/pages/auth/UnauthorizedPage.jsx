import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldX, ArrowLeft } from 'lucide-react';

export default function UnauthorizedPage() {
  return (
    <div className="min-h-screen bg-bg-primary flex items-center justify-center px-4">
      <div className="text-center max-w-md">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-6">
          <ShieldX className="w-8 h-8 text-red-400" />
        </div>
        <h1 className="text-3xl font-bold text-text-primary mb-2">Access Denied</h1>
        <p className="text-text-secondary mb-8">
          You do not have the required permissions to access this page.
          If you believe this is an error, please contact your administrator.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-sm font-medium border border-border-default transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Go to Home
        </Link>
      </div>
    </div>
  );
}