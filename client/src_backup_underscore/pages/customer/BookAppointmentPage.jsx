import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { appointmentApi } from '../../api/appointment.api';
import { hierarchyApi } from '../../api/hierarchy.api';
import { organizationApi } from '../../api/organization.api';
import { useAuth } from '../../context/AuthContext';
import { getOperationalDateStr, addDaysToDateStr } from '../../utils/operationalDate';
import {
  Calendar,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Sparkles,
} from 'lucide-react';

export default function BookAppointmentPage() {
  const { slug, serviceId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [org, setOrg] = useState(null);
  const [service, setService] = useState(null);
  const [selectedDate, setSelectedDate] = useState(() => getOperationalDateStr());
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);

  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');

  const [loading, setLoading] = useState(true);
  const [fetchingSlots, setFetchingSlots] = useState(false);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState(null);

  // Load Org & Service
  useEffect(() => {
    const fetchOrgAndService = async () => {
      try {
        setLoading(true);
        const orgRes = await organizationApi.getBySlug(slug);
        setOrg(orgRes.data.organization);

        const servicesRes = await hierarchyApi.getPublicServices(orgRes.data.organization._id);
        const found = servicesRes.data.find((s) => s._id === serviceId);
        if (!found) throw new Error('The requested service is unavailable.');
        setService(found);
      } catch (err) {
        setError(err?.response?.data?.message || err.message || 'Failed to load service information.');
      } finally {
        setLoading(false);
      }
    };
    fetchOrgAndService();
  }, [slug, serviceId]);

  // Branch-local operational dates (BUG-08): slots are branch wall times.
  const branchTimeZone = service?.branchId?.timezone || undefined;
  const operationalToday = getOperationalDateStr(branchTimeZone);
  const maximumDate = addDaysToDateStr(operationalToday, org?.settings?.maxAdvanceBookingDays || 7);

  // If the branch operates ahead of the browser timezone, the initial
  // browser-local date may already be "yesterday" for the branch — clamp it.
  useEffect(() => {
    if (branchTimeZone && selectedDate < operationalToday) {
      setSelectedDate(operationalToday);
    }
    // Only re-clamp when the branch timezone becomes known/changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchTimeZone]);

  // Fetch Available Slots on Date Change
  useEffect(() => {
    if (!service) return;
    let active = true;
    const fetchSlots = async () => {
      try {
        setFetchingSlots(true);
        setSelectedSlot(null);
        const res = await appointmentApi.getAvailableSlots(service._id, selectedDate);
        if (active) {
          setSlots((res.data.slots || []).filter((slot) => slot.isAvailable));
          setError(null);
        }
      } catch (err) {
        if (active) {
          setSlots([]);
          setError(err?.response?.data?.message || err.message || 'Failed to load available slots.');
        }
      } finally {
        if (active) setFetchingSlots(false);
      }
    };
    fetchSlots();
    return () => {
      active = false;
    };
  }, [service, selectedDate]);

  const handleBook = async (e) => {
    e.preventDefault();
    if (!selectedSlot || !customerName || !customerPhone || booking) return;

    try {
      setBooking(true);
      setError(null);
      await appointmentApi.bookAppointment({
        serviceId: service._id,
        appointmentDate: selectedDate,
        startTime: selectedSlot.startTime,
        endTime: selectedSlot.endTime,
        customerName,
        customerPhone,
      });

      navigate('/my-appointments', { replace: true });
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Booking failed. Slot may already be reserved.');
    } finally {
      setBooking(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col items-center justify-center">
        <div className="relative w-16 h_16">
          <div className="absolute inset-0 rounded-2xl bg-accent-primary/5 animate-ping" />
          <div className="relative w_16 h_16 rounded_2xl bg-bg-card/30 border border-border-default flex items-center justify-center shadow-md shadow-bg-bg-primary/20 animate-pulse">
            <Loader2 className="w_8 h_8 text-accent-primary animate-spin" />
          </div>
        </div>
        <p className="text-sm font-bold text_text-primary mb_1">Preparing appointment schedule...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary flex flex-col justify-between">
      {/* Header Bar */}
      <header className="border-b border-border-default/80 bg-bg-card/70 backdrop-blur sticky top-0 z-50">
        <div className="max-w-md mx-auto px_4 h_14 flex items-center justify-between">
          <Link
            to={`/org/${slug}`}
            className="flex items-center space-x_1.5 text-xs font-semibold text_text_muted/40 hover:text_text-primary transition"
          >
            <ArrowLeft className="w_4 h_4" />
            <span>Back</span>
          </Link>
          <span className="text-xs font-bold text_accent-primary flex items-center gap_1">
            <Calendar className="w_3.5 h_3.5" />
            Book Appointment
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-md mx-auto px_4 py_8 flex-1 w-full flex flex-col justify-center">
        <div className="bg-bg-card/60 border border-border-default/80 rounded-3xl p_6 shadow-md backdrop-blur space-y_6">
          <div className="text-center">
            <div className="inline-flex items-center gap_1.5 px_3 py_1 rounded-full bg-accent-primary/10 border border-accent-primary/25 text-accent-primary/60 text-xs font-semibold mb_2">
              <Sparkles className="w_3.5 h_3.5" /> {org?.name}
            </div>
            <h1 className="text_2xl font-extrabold text_text-primary mb_1">Schedule Appointment</h1>
            <p className="text-xs text_text_muted/40">
              Reserve a time slot for <span className="text_text-primary font-semibold">{service?.name}</span>
            </p>
            {service?.branchId?.name && (
              <p className="text_[11px] text_text_muted/40 mt_1">Branch: {service.branchId.name} · Times shown in branch local time</p>
            )}
          </div>

          {error && (
            <div className="p_3.5 rounded-xl bg-danger/10 border border-danger/20 text-danger/80 flex items-center gap_2">
              <AlertCircle className="w_4 h_4" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleBook} className="space-y_5 text-xs">
            {/* Date Picker */}
            <div>
              <label className="block text_text_muted/40 font-medium mb_1 flex items-center gap_1.5">
                <Calendar className="w_3.5 h_3.5 text_accent-primary" /> Select Date
              </label>
              <input
                type="date"
                min={operationalToday}
                max={maximumDate}
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50 rounded-xl pl_3.5 py_2.5 required"
              />
            </div>

            {/* Slots Grid */}
            <div>
              <label className="block text_text_muted/40 font-medium mb_2 flex items-center justify-between">
                <span className="flex items-center gap_1.5">
                  <Clock className="w_3.5 h_3.5 text_accent-primary" />
                  Available Time Slots (Branch Local Time)
                </span>
                {fetchingSlots && <Loader2 className="w_3.5 h_3.5 text_accent-primary animate_spin" />}
              </label>

              {slots.length === 0 ? (
                <div className="p_4 rounded-xl bg_bg-card/30 border border-border-default text-center text_text_muted/50">
                  No slots available for this date.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap_2 max-h_48 overflow-y-auto pr_1">
                  {slots.map((slot) => {
                    const isSelected = selectedSlot?.startTime === slot.startTime;
                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        disabled={!slot.isAvailable}
                        onClick={() => setSelectedSlot(slot)}
                        className={`py_2 px_2.5 rounded_2xl border text-center transition font-mono font-semibold ${
                          isSelected
                            ? 'bg_accent-primary/20 border-accent-primary/40 text_accent-primary shadow-lg shadow-accent-primary/30'
                            : slot.isAvailable
                              ? 'bg-bg-card/60 border-border-default text_text-primary:hover:border-border-default/60'
                              : 'bg-bg-card/40 border-border-default/60 text_text_muted/40 line-through cursor-not-allowed'
                        }`}
                      >
                        {slot.startTime}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Customer Inputs */}
            <div>
              <label className="block text_text_muted/40 font-medium mb_1">Full Name</label>
              <input
                type="text"
                placeholder="e.g. Sarah Connor"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50 rounded-xl pl_3.5 py_2.5 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text_text_muted/40 font-medium mb_1">Phone Number</label>
              <input
                type="tel"
                placeholder="+1 (555) 019-2834"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full bg-bg-card/80 border border-border-default text-text-primary placeholder:text-text-muted-var focus:outline-none focus:border-accent-primary/50 rounded-xl pl_3.5 py_2.5 focus:outline-none"
                required
              />
            </div>

            <button
              type="submit"
              disabled={booking || !selectedSlot}
              className="w-full py_3 rounded-xl bg_accent-primary/20 hover:bg_accent-primary/30 text_text-primary text-xs font-bold flex items-center justify-center gap_2 shadow-lg shadow-accent-primary/25 transition disabled:opacity_50"
            >
              {booking ? <Loader2 className="w_4 h_4 animate_spin" /> : <CheckCircle2 className="w_4 h_4" />}
              <span>Confirm Appointment Reservation</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}