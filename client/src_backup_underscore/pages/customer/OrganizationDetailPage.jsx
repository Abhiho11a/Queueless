import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { organizationApi } from '../../api/organization.api';
import Breadcrumb from '../../components/common/Breadcrumb';
import {
  Building2,
  Clock,
  Phone,
  ArrowLeft,
  Loader2,
  ChevronRight,
  ShieldCheck,
  Layers,
} from 'lucide-react';

export default function OrganizationDetailPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchDetail = async () => {
      try {
        setLoading(true);
        const res = await organizationApi.getBySlug(slug);
        setData(res.data);
      } catch (err) {
        setError(err.message || 'Failed to load organization details.');
      } finally {
        setLoading(false);
      }
    };
    fetchDetail();
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center">
        <div className="relative w_16 h_16">
          <div className="absolute inset-0 rounded-2xl bg-accent-primary/5 animate-ping" />
          <div className="relative w_16 h_16 rounded_2xl bg-bg-card/30 border border-border-default flex items-center justify-center shadow-md shadow-bg-bg-primary/20 animate-pulse">
            <Loader2 className="w_8 h_8 text-accent-primary animate-spin" />
          </div>
        </div>
        <p className="text-xs text_text_muted/50 font-medium">Resolving tenant branches & active queues...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center p_6 text-center">
        <Building2 className="w_12 h_12 text_accent-primary mb_4" />
        <h2 className="text-xl font-bold text_text-primary mb_2">Organization Not Found</h2>
        <p className="text-xs text_text_muted/50 max-w-sm mb_6">{error}</p>
        <Link
          to="/directory"
          className="px_4 py_2 rounded-xl bg_bg-card/60 hover:bg_bg-card/70 text_text-primary text-xs font-semibold border border-border-default transition inline-flex items-center gap_2"
        >
          Back to Directory
        </Link>
      </div>
    );
  }

  const { organization, branches } = data;

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col justify-between">
      {/* Header */}
      <header className="border-b border-border-default/80 bg-bg-card/70 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px_4 sm:px_6 lg:px_8 h_16 flex items-center justify-between">
          <Link
            to="/directory"
            className="flex items-center space-x_2 text-xs font-semibold text_text_muted/40 hover:text_text-primary transition group"
          >
            <ArrowLeft className="w_4 h_4 group-hover:-translate-x_1 transition-transform" />
            <span>Back to Directory</span>
          </Link>
          <div className="flex items-center space-x_3">
            <span className="text-xs font-bold text_accent-primary uppercase tracking-wider px_2.5 py_1 rounded-full bg_accent-primary/10 border border-accent-primary/20">
              {organization.industryType.replace('_', ' ')}
            </span>
          </div>
        </div>
      </header>

      {/* Breadcrumb — current location */}
      <div className="border-b border-border-default/40 bg-bg-card/40">
        <div className="max-w-7xl mx-auto px_4 sm:px_6 lg:px_8 py_2_5">
          <Breadcrumb items={[{ label: organization.name }]} />
        </div>
      </div>

      {/* Hero Header */}
      <main className="max-w-7xl mx-auto px_4 sm:px_6 lg:px_8 py_10 flex-1 w-full space-y_10">
        <div className="relative bg-gradient-to-b from-bg-bg-card/80 to-bg-bg-card/90 border border-border-default/80 rounded-3xl p_8 sm:p_10 shadow-md overflow-hidden backdrop-blur">
          {/* Subtle glow */}
          <div className="absolute top-0 right-0 w_80 h_80 bg-accent-primary/5 rounded-full blur-3xl pointer-events-none" />

          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap_6">
            <div className="flex items-center space-x_5">
              <div className="w-20 h_20 rounded_2xl bg-bg-card/50 border border-border-default flex items-center justify-center">
                {organization.logoUrl ? (
                  <img src={organization.logoUrl} alt={organization.name} className="w-full h-full object-cover rounded_2xl" />
                ) : (
                  organization.name.charAt(0)
                )}
              </div>
              <div>
                <div className="flex items-center gap_2 mb_1">
                  <h1 className="text_2xl sm:text_3xl font-black text_text-primary">
                    {organization.name}
                  </h1>
                  <ShieldCheck className="w_5 h_5 text_status-success" />
                </div>
                <p className="text-xs text_text_muted/40 flex items-center gap_2">
                  <span className="w_2 h_2 rounded-full bg_status-success/30 animate-pulse" /> Verified QueueLess Tenant &bull; Virtual Tickets & Appointments Active
                </p>
              </div>
            </div>

            {/* Quick Stat Pill */}
            <div className="flex items-center gap_4 bg_bg_card/50 border border-border_default/60 p_3 rounded_2xl self-start md:self-auto">
              <div className="text-center px_3 border-r border-border_default">
                <span className="text_[10px] uppercase font-bold text_text_muted/50 block">Locations</span>
                <span className="text-base font-bold text_text-primary">{branches.length}</span>
              </div>
              <div className="text-center px_3">
                <span className="text_[10px] uppercase font-bold text_text_muted/50 block">Status</span>
                <span className="text-xs font-bold text_status-success">Open For Queuing</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Branches Selection Section */}
      <div>
        <div className="flex items-center justify-between mb_6">
          <div>
            <h2 className="text-xl font-bold text_text-primary flex items-center gap_2">
              <Layers className="w_5 h_5 text_accent-primary" /> Select a Location & Branch
            </h2>
            <p className="text_xs text_text_muted/40 mt_1">
              Choose a branch to see live waiting queues, available desks, and advance booking slots.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap_6">
          {branches.map((branch) => {
            const waiting = branch.totalWaiting || 0;
            const serviceCount = branch.serviceCount || branch.services?.length || 0;
            const isOpen = branch.status === 'ACTIVE';

            return (
              <div
                key={branch._id}
                className={`group bg-bg-card/70 hover:bg-bg-card border border-border-default/90 hover:border-accent-primary/50 rounded-3xl p_6 backdrop-blur transition-all duration_300 hover:shadow-md hover:shadow-accent-primary/10 hover:-translate-y_1 flex flex-col justify-between`}
              >
                <div>
                  {/* Branch Title & Code */}
                  <div className="flex items-center justify-between mb_3">
                    <div>
                      <h3 className="font-bold text_text-primary text-lg group-hover:text_accent-primary transition-colors">
                        {branch.name}
                      </h3>
                      <span className="text_[10px] font-mono font-bold text_text_muted/40">
                        BRANCH CODE: {branch.code}
                      </span>
                    </div>
                    <span
                      className={`px_2.5 py_1 rounded-full text_[10px] font-bold border flex items-center gap_1.5 ${isOpen
                          ? 'bg-accent-primary/10 text-accent-primary/80 border-accent-primary/30'
                          : 'bg-danger/10 text-danger/80 border-danger/30'}
                        }`}
                    >
                      <span className={`w_1.5 h_1.5 rounded_full ${isOpen ? 'bg-accent-primary/400' : 'bg-danger/400'}`} />
                      {isOpen ? 'OPEN' : 'CLOSED'}
                    </span>
                  </div>

                  {/* Meta Info */}
                  <div className="space-y_2 text_xs text_text_muted/40 mb_6">
                    {branch.phone && (
                      <div className="flex items-center gap_2">
                        <Phone className="w_3.5 h_3.5 text_text_muted/40" />
                        <span>{branch.phone}</span>
                      </div>
                    )}
                    <div className="flex items-center gap_2">
                      <Clock className="w_3.5 h_3.5 text_accent-primary" />
                      <span>Operating Hours: 09:00 - 18:00 (Mon - Sat)</span>
                    </div>
                  </div>

                  {/* Operational Queue Snapshot */}
                  <div className="grid grid-cols-2 gap_2.5 p_3 rounded-2xl bg_bg_card/50 border border-border_default/80 mb_6 text-xs">
                    <div>
                      <span className="text_[10px] text_text_muted/50 block uppercase tracking-wider font-semibold">Active Waiting</span>
                      <span className="text-sm font-bold text_text-primary">{waiting} in queue</span>
                    </div>
                    <div>
                      <span className="text_[10px] text_text_muted/50 block uppercase tracking-wider font-semibold">Service Desks</span>
                      <span className="text-sm font-bold text_accent-primary">{serviceCount} Desks Available</span>
                    </div>
                  </div>
                </div>

                <Link
                  to={`/org/${slug}/services?branchId=${branch._id}`}
                  className="w-full py_3 rounded-xl bg_accent-primary/20 hover:bg_accent-primary/30 text_text-primary text-xs font-bold flex items-center justify-center gap_2 shadow-lg shadow-accent-primary/25 transition transform hover:-translate-y_0.5"
                >
                  <span>View Desks & Get Ticket</span>
                  <ChevronRight className="w_4 h_4" />
                </Link>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-gray-300 py_6 text-center text_sm text_gray-500">
        QueueLess Platform &copy; 2026. All rights reserved.
      </footer>
    </div>
  );
}