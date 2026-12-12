const fs=require('fs');
const content = String.raw`import React, { useState, useEffect } from 'react';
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
    link.download = ` + "`queueless-qr-${qrMode === 'service' ? qrData.service?.name : qrData.branch?.name}.png`" + String.raw`;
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

  const selectedBranch = branches.find((b) => b._id === selectedBranchId);

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-4">
      <style>{` + "`" + String.raw`
        @media print {
          body * { visibility: hidden !important; }
          #printable-kiosk-stand, #printable-kiosk-stand * { visibility: visible !important; }
          #printable-kiosk-stand {
            position: fixed !important;
            left: 50% !important;
            top: 24px !important;
            transform: translateX(-50%) !important;
            width: min(720px, calc(100% - 48px)) !important;
            margin: 0 !important;
            box-shadow: none !important;
          }
        }
      ` + "`" + String.raw`}</style>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse flex-shrink-0" />
            <h1 className="text-xl sm:text-2xl font-black text-text-primary tracking-tight">QR Ticket Stand & Kiosks</h1>
          </div>
          <p className="text-xs sm:text-sm text-text-secondary">
            Generate and print QR codes for counters, entrance kiosks, and waiting areas.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleDownload}
            disabled={!qrData?.qrDataUrl}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-bg-secondary text-text-primary text-xs font-semibold border border-border-default transition disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Download PNG</span>
          </button>
          <button
            onClick={handlePrint}
            disabled={!qrData?.qrDataUrl}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-soft transition disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            <span>Print Stand</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Controls */}
      <div className="bg-white border border-border-default rounded-2xl p-4 shadow-soft">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex items-center p-1 bg-bg-secondary rounded-xl border border-border-default w-full sm:w-auto">
            <button
              onClick={() => setQrMode('service')}
              className={` + "`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center justify-center gap-2 ${" + `
                qrMode === 'service'
                  ? 'bg-brand-600 text-white shadow-soft'
                  : 'text-text-secondary hover:text-text-primary'
              }` + "`" + String.raw`}
            >
              <Layers className="w-4 h-4" />
              <span>Service Desk QR</span>
            </button>
            <button
              onClick={() => setQrMode('branch')}
              className={` + "`flex-1 sm:flex-none px-3.5 py-2 rounded-lg text-xs font-semibold transition inline-flex items-center justify-center gap-2 ${" + `
                qrMode === 'branch'
                  ? 'bg-brand-600 text-white shadow-soft'
                  : 'text-text-secondary hover:text-text-primary'
              }` + "`" + String.raw`}
            >
              <Building2 className="w-4 h-4" />
              <span>Entrance Kiosk QR</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 xl:flex xl:items-end">
            <div className="min-w-0">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">
                Branch Location
              </label>
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full xl:w-56 bg-white border border-border-default rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100"
              >
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>

            {qrMode === 'service' && (
              <div className="min-w-0">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">
                  Target Service Desk
                </label>
                <select
                  value={selectedServiceId}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className="w-full xl:w-64 bg-white border border-border-default rounded-xl px-3 py-2 text-xs text-text-primary focus:outline-none focus:border-brand-300 focus:ring-2 focus:ring-brand-100"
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

      {/* Main content */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)] gap-4 items-start">
        {/* Printable stand */}
        <div
          id="printable-kiosk-stand"
          className="bg-white rounded-3xl p-5 sm:p-6 shadow-soft border border-border-default flex flex-col items-center text-center relative overflow-hidden"
        >
          <div className="w-full h-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 absolute top-0 left-0" />

          <div className="pt-1 mb-3">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-700 block mb-1">
              {org?.name || 'Smart Digital Queue'}
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-text-primary leading-tight">
              {qrMode === 'service' ? qrData?.service?.name || 'Virtual Service Desk' : 'Welcome to QueueLess'}
            </h2>
            <p className="text-[11px] text-text-muted mt-1">
              {qrMode === 'service'
                ? ` + "`Token Prefix: ${qrData?.service?.prefix || 'Q'}`" + String.raw`
                : ` + "`${selectedBranch?.name || 'Main Entrance'} Kiosk`" + String.raw`}
            </p>
          </div>

          <div className="my-2 p-3 bg-white border border-border-default rounded-2xl shadow-inner inline-block">
            {qrData?.qrDataUrl ? (
              <img
                src={qrData.qrDataUrl}
                alt="Scan to Join Queue"
                className="w-44 h-44 sm:w-52 sm:h-52 xl:w-56 xl:h-56 object-contain"
              />
            ) : (
              <div className="w-44 h-44 sm:w-52 sm:h-52 xl:w-56 xl:h-56 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
              </div>
            )}
          </div>

          <div className="space-y-2 max-w-sm mt-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>No app required &bull; zero waiting in line</span>
            </div>
            <p className="text-sm font-semibold text-text-primary leading-snug">
              Scan with your phone camera to get an instant live digital token.
            </p>
            <p className="text-[11px] text-text-muted">
              Get live on-screen updates when your counter is ready.
            </p>
          </div>
        </div>

        {/* Side panel */}
        <div className="space-y-4 min-w-0">
          <div className="bg-white border border-border-default rounded-2xl p-4 sm:p-5 shadow-soft space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-100 flex items-center justify-center flex-shrink-0">
                <QrCode className="w-4 h-4 text-brand-600" />
              </div>
              <div>
                <h3 className="font-bold text-text-primary text-sm">Direct link & kiosk URL</h3>
                <p className="text-[11px] text-text-muted">Share by SMS/WhatsApp or open on an entrance tablet.</p>
              </div>
            </div>

            <div className="flex items-center gap-2 p-2 rounded-xl bg-bg-secondary border border-border-default">
              <input
                type="text"
                readOnly
                value={qrData?.targetUrl || ''}
                className="bg-transparent text-[11px] text-text-secondary font-mono px-2 py-1.5 flex-1 min-w-0 focus:outline-none truncate"
              />
              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-bg-card text-text-secondary text-xs font-semibold border border-border-default transition flex-shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              {qrData?.targetUrl && (
                <a
                  href={qrData.targetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-lg bg-white hover:bg-bg-card text-text-primary border border-border-default transition flex-shrink-0"
                  title="Open in new tab"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Mode</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5">{qrMode === 'service' ? 'Service desk' : 'Branch entrance'}</p>
              </div>
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Branch</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5 truncate">{selectedBranch?.name || '—'}</p>
              </div>
              <div className="rounded-xl bg-bg-secondary/60 border border-border-default px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Target</p>
                <p className="text-xs font-semibold text-text-primary mt-0.5 truncate">
                  {qrMode === 'service' ? (qrData?.service?.name || 'Select a service') : 'All services'}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-border-default rounded-2xl p-4 sm:p-5 shadow-soft">
            <h4 className="font-bold text-text-primary text-sm mb-2">Printing tips</h4>
            <ul className="text-[11px] text-text-secondary space-y-1.5 list-disc list-inside">
              <li>Print on A4/A5 portrait for best scan distance.</li>
              <li>Use an acrylic stand holder at the counter or entrance.</li>
              <li>Keep the QR well lit and unobstructed for fast camera scans.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
`;
fs.writeFileSync('src/pages/admin/QrDeskPage.jsx', content, 'utf8');
console.log('ok');
