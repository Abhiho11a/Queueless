import React from 'react';
import { useSocket } from '../../context/SocketContext';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Ticket, Loader2, CheckCircle2, XCircle, Bell, Calendar, Users, ShieldCheck, Clock, Building2 } from 'lucide-react';

export default function LiveTicketPage() {
  const { socket } = useSocket();
  const { user } = useAuth();
  const { ticketId } = useParams();

  const [entry, setEntry] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);
  const [showConfirmModal, setShowConfirmModal] = React.useState(false);

  useEffect(() => {
    const fetchTicket = async () => {
      try {
        setLoading(true);
        const res = await fetch(`/api/tickets/${ticketId}`);
        const data = await res.json();
        setEntry(data);
        setError(null);
      } catch (err) {
        setError(err?.message || 'Failed to load ticket.');
      } finally {
        setLoading(false);
      }
    };
    fetchTicket();
  }, [ticketId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center">
        <div className="relative w-16 h-16">
          <div className="absolute inset-0 rounded-2xl bg-accent-primary/5 animate-ping" />
          <div className="relative w-16 h-16 rounded-2xl bg-bg-card/30 border border-border-default flex items-center justify-center shadow-md shadow-bg-bg-primary/20 animate-pulse">
            <Loader2 className="w-8 h-8 text-accent-primary animate-spin" />
          </div>
        </div>
        <p className="text-sm font-bold text-text-primary mb-1">Loading ticket...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center">
        <Building2 className="w-12 h-12 text-accent-primary mb-4" />
        <p className="text-sm text-text-muted/50 mb-2">{error}</p>
        <button onClick={() => setShowConfirmModal(true)} className="px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition">Try Again</button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col gap-6">
      <div className="border-b border-border-default/80 bg-bg-card/80 backdrop-blur-xl sticky top-0 z-50 py-2">
        <div className="max-w-7xl mx-auto px-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Ticket className="w-4 h-4 text-accent-primary" />
            <span className="text-xl font-bold text-text-primary">Live Ticket</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-text-muted">
            <Calendar className="w-3.5 h_3.5" />
            {entry?.status?.toLowerCase() || 'waiting'}
          </div>
        </div>
      </div>

      <main className="flex-1 w-full">
        {entry && entry.status === 'WAITING' && peopleAhead !== undefined && (
          <div className="border-t border-border-default/80 pt-4 space-y-2.5 text-xs text-text-muted-var">
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-success/10 border border-success/30">
              <CheckCircle2 className="w-4 h-4 text-success flex-shrink-0" />
              <span className="text-xs font-semibold text-success">You're next! Please stay ready.</span>
            </div>
          </div>
        )}

        {entry && entry.status === 'WAITING' && (
          <Fragment>
            <div className="border-t border-border-default/80 pt-4 space-y-2.5 text-xs text-text-muted-var">
              <div className="flex justify-between items-center">
                <span>Service Desk</span>
                <span className="font-semibold text-text-primary">
                  {entry.serviceId?.name || 'Service'}
                </span>
              </div>
              {entry.branchId?.name && (
                <div className="flex justify-between items-center">
                  <span>Branch</span>
                  <span className="font-semibold text-text-primary">{entry.branchId.name}</span>
                </div>
              )}
              {(entry.assignedCounterId?.name || entry.assignedCounterId?.counterNumber) && (
                <div className="flex justify-between items-center">
                  <span>Assigned Counter</span>
                  <span className="font-semibold text-text-primary">
                    {entry.assignedCounterId.name || `Counter #${entry.assignedCounterId.counterNumber}`}
                  </span>
                </div>
              )}
            </div>
          </Fragment>
        )}

        {entry && entry.status === 'WAITING' && peopleAhead !== undefined && peopleAhead > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-bg-card border border-border-default text-center">
              <Users className="w-4 h-4 text-accent-primary mx-auto mb-1.5" />
              <span className="text-2xl font-black text-text-primary block leading-tight">{peopleAhead}</span>
              <span className="text-xs text-text-muted-var font-semibold">People Ahead</span>
            </div>
            <div className="p-3.5 rounded-xl bg-bg-card border border-border-default text-center">
              <Clock className="w-4 h-4 text-accent-primary mx-auto mb-1.5" />
              <span className="text-2xl font-black text-text-primary block leading-tight font-mono">
                ~{entry.estimatedWaitMinutes ?? 0}m
              </span>
              <span className="text-xs text-text-muted-var font-semibold">Est. Wait Time</span>
            </div>
          </div>
        )}

        {entry && entry.status === 'CALLED' && (
          <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6 text-center">
            <ShieldCheck className="w-8 h-8 text-status-success mx-auto mb-4" />
            <p className="text-2xl font-bold text-status-success">Proceed to Counter</p>
            <p className="text-text-muted/50">Your ticket has been called. Please proceed to the designated counter.</p>
          </div>
        )}

        {entry && entry.status === 'IN_SERVICE' && (
          <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6 text-center">
            <Clock className="w-8 h-8 text-accent-primary mx-auto mb-4" />
            <p className="text-2xl font-bold text-accent-primary">Now Being Served</p>
            <p className="text-text-muted/50">A counter is currently serving your ticket.</p>
          </div>
        )}

        {entry && entry.status === 'COMPLETED' && (
          <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6 text-center">
            <CheckCircle2 className="w-8 h-8 text-status-success mx-auto mb-4" />
            <p className="text-2xl font-bold text-status-success">Completed</p>
            <p className="text-text-muted/50">Your ticket has been completed. Thank you for visiting!</p>
          </div>
        )}

        {entry && entry.status === 'CANCELLED' && (
          <div className="bg-bg-card/60 border border-border-default rounded-2xl p-6 text-center">
            <XCircle className="w-8 h-8 text-danger mx-auto mb-4" />
            <p className="text-2xl font-bold text-danger">Cancelled</p>
            <p className="text-text-muted/50">Your ticket has been cancelled.</p>
          </div>
        )}

        {entry && entry.status === 'WAITING' && showConfirmModal && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur z-50 flex items-center justify-center">
            <div className="bg-bg-card/80 rounded-2xl p-8 w-80 max-w-full text-center">
              <p className="text-xl text-text-primary mb-4">Confirm Cancellation</p>
              <p className="text-text-muted/60 mb-6">Are you sure you want to cancel this ticket?</p>
              <div className="flex gap-4">
                <button onClick={() => setShowConfirmModal(false)} className="px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition">No</button>
                <button onClick={() => { setShowConfirmModal(false); setEntry(null); }} className="px-4 py-2 rounded-xl bg-danger/10 hover:bg-danger/20 text-danger text-xs font-semibold border border-border-default transition">Yes, Cancel</button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-8">
          <button onClick={() => setShowConfirmModal(true)} className="px-6 py-3 rounded-xl bg-accent-primary/20 hover:bg-accent-primary/30 text-text-primary text-xs font-semibold border border-accent-primary/30 transition">
            <XCircle className="w-4 h_4" /> Cancel Ticket
          </button>
        </div>
      </main>
    </div>
  );
}