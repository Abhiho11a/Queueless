import React, { useState, useEffect } from 'react';
import { qrApi } from '../../api/qr.api';
import { organizationApi } from '../../api/organization.api';
import { hierarchyApi } from '../../api/hierarchy.api';
import {
  QrCode,
  Printer,
  Download,
  Copy,
  Check,
  ExternalLink,
  Layers,
  Building2,
  Loader2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

export default function QrDeskPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [org, setOrg] = useState(null);
  const [branches, setBranches] = useState([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [qrData, setQrData] = useState(null);
  const [copied, setCopied] = useState(false);
  const [qrMode, setQrMode] = useState('service'); // 'service' | 'branch'

  // Fetch organization and branches
  useEffect(() => {
    const fetchOrg = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await organizationApi.getMyOrg();
        setOrg(res.data.organization);
        const loadedBranches = res.data.branches || [];
        setBranches(loadedBranches);
        if (loadedBranches.length > 0) {
          setSelectedBranchId(loadedBranches[0]._id);
        }
      } catch (err) {
        setError(err.message || 'Failed to load organization');
      } finally {
        setLoading(false);
      }
    };
    fetchOrg();
  }, []);

  // Fetch services when branch changes
  useEffect(() => {
    if (!selectedBranchId) return;
    const fetchServices = async () => {
      try {
        const res = await hierarchyApi.getServices({ branchId: selectedBranchId });
        const list = res.data || [];
        setServices(list);
        if (list.length > 0) {
          setSelectedServiceId(list[0]._id);
        } else {
          setSelectedServiceId('');
        }
      } catch (err) {
        console.warn('Failed to load services', err);
      }
    };
    fetchServices();
  }, [selectedBranchId]);

  // Fetch QR Code data
  useEffect(() => {
    const fetchQR = async () => {
      try {
        if (qrMode === 'service' && selectedServiceId) {
          const res = await qrApi.getServiceQR(selectedServiceId);
          setQrData(res.data);
        } else if (qrMode === 'branch' && selectedBranchId) {
          const res = await qrApi.getBranchQR(selectedBranchId);
          setQrData(res.data);
        }
      } catch (err) {
        console.warn('Failed to fetch QR data', err);
      }
    };
    fetchQR();
  }, [qrMode, selectedServiceId, selectedBranchId]);

  const handleCopy = () => {
    if (qrData?.targetUrl) {
      navigator.clipboard.writeText(qrData.targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (!qrData?.qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrData.qrDataUrl;
    link.download = `queueless-qr-${qrMode === 'service' ? qrData.service?.name : qrData.branch?.name}.png`;
    link.click();
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 text-brand-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-10 max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border-default">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-brand-400 animate-pulse" />
            <h1 className="text-2xl sm:text-3xl font-black text-text-primary">QR Ticket Stand & Kiosks</h1>
          </div>
          <p className="text-xs sm:text-sm text-text-secondary">
            Generate and print branded physical QR codes for counters, entrance kiosks, and customer waiting areas.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleDownload}
            disabled={!qrData?.qrDataUrl}
            className="px-4 py-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary text-xs font-bold border border-border-default hover:border-border-soft transition"
          >
            <Download className="w-4 h-4" />
            <span>Download PNG</span>
          </button>
          <button
            onClick={handlePrint}
            disabled={!qrData?.qrDataUrl}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-brand-500/20 flex items-center gap-2 transition"
          >
            <Printer className="w-4 h-4" />
            <span>Print Stand</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 text-xs flex items-center gap-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Control Filters */}
      <div className="bg-bg-card/50 border-border-default rounded-3xl p-6 backdrop-blur space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Mode Switcher */}
          <div className="flex items-center p-1 bg-bg-card rounded-2xl border border-border-default">
            <button
              onClick={() => setQrMode('service')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                qrMode === 'service'
                  ? 'bg-brand-600 text-white shadow-md'
                  : 'text-text-secondary hover:text-slate-200'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>Service Desk QR</span>
            </button>
            <button
              onClick={() => setQrMode('branch')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                qrMode === 'branch'
                  ? 'bg-brand-600 text-white shadow-md'
                  : 'text-text-secondary hover:text-slate-200'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Entrance Kiosk QR</span>
            </button>
          </div>

          {/* Branch & Service Selectors */}
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Branch Location
              </label>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="bg-bg-card/80 border-border-default rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand-500"
              >
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>

            {qrMode === 'service' && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Target Service Desk
                </label>
                <select
                  value={selectedServiceId}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className="bg-bg-card/80 border-border-default rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand-500"
                >
                  {services.map((s) => (
                    <option key={s._id} value={s._id}>
                      [{s.prefix}] {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Printable Preview Card (Print-styled) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Printable Stand Mockup */}
        <div
          id="printable-kiosk-stand"
          className="bg-bg-card rounded-3xl p-8 sm:p-10 shadow-2xl border-border-default flex flex-col items-center text-center relative overflow-hidden"
        >
          {/* Subtle Top Accent */}
          <div className="w-full h-3 bg-gradient-to-r from-blue-600 to-indigo-600 absolute top-0 left-0" />

          {/* Organization Title */}
          <div className="mb-4">
            <span className="text-[11px] font-black uppercase tracking-widest text-blue-600 block mb-1">
              {org?.name || 'Smart Digital Queue'}
            </span>
            <h2 className="text-2xl font-black text-text-primary leading-tight">
              {qrMode === 'service' ? qrData?.service?.name || 'Virtual Service Desk' : 'Welcome to QueueLess'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {qrMode === 'service'
                ? `Token Prefix: ${qrData?.service?.prefix || 'Q'}`
                : `${branches.find((b) => b._id === selectedBranchId)?.name || 'Main Entrance'} Kiosk`}
            </p>
          </div>

          {/* QR Code Container */}
          <div className="my-6 p-4 bg-bg-card border-border-default rounded-2xl shadow-inner inline-block">
            {qrData?.qrDataUrl ? (
              <img
                src={qrData.qrDataUrl}
                alt="Scan to Join Queue"
                className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
              />
            ) : (
              <div className="w-56 h-56 flex items-center justify-center">
                <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
              </div>
            )}
          </div>

          {/* Call to Action */}
          <div className="space-y-2 max-w-sm">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>No App Required &bull; Zero Waiting in Line</span>
            </div>
            <p className="text-sm font-bold text-text-secondary">
              Scan with your phone's camera to get an instant live digital token.
            </p>
            <p className="text-xs text-text-secondary">
              Receive live SMS / screen alerts as soon as your counter is ready.
            </p>
          </div>
        </div>

        {/* Instructions & Direct Link sharing */}
        <div className="space-y-6">
          <div className="bg-bg-card/60 border-border-default rounded-3xl p-6 backdrop-blur space-y-4">
            <h3 className="font-bold text-text-primary text-base flex items-center gap-2">
              <QrCode className="w-5 h-5 text-brand-600" />
              <span>Direct Link & Kiosk URL</span>
            </h3>
            <p className="text-xs text-text-secondary">
              You can also share this link directly via SMS, WhatsApp, or set it as a fullscreen kiosk display at entrance tablets.
            </p>

            <div className="flex items-center gap-2 p-2 rounded-2xl bg-bg-card border border-border-default">
              <input
                type="text"
                readOnly
                value={qrData?.targetUrl || ''}
                className="bg-transparent text-xs text-text-secondary font-mono px-3 py-1.5 flex-1 focus:outline-none truncate"
              />
              <button
                onClick={handleCopy}
                className="px-3 py-1.5 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-secondary text-xs font-bold border border-border-default flex items-center gap-1.5 transition"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              {qrData?.targetUrl && (
                <a
                  href={qrData.targetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-xl bg-bg-card hover:bg-bg-secondary text-text-primary border border-border-default transition"
                  title="Open in new tab"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          <div className="bg-bg-card/40 border-border-default/80 rounded-3xl p-6 space-y-3">
            <h4 className="font-bold text-text-primary text-sm">Printing Tips</h4>
            <ul className="text-xs text-text-secondary space-y-2 list-disc list-inside">
              <li>Print on standard A4 or A5 paper in portrait orientation.</li>
              <li>Acrylic table-top sign holders (L-shape or T-shape) provide optimal durability for customer desks.</li>
              <li>Ensure good lighting above counters for instant camera scanning.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}










