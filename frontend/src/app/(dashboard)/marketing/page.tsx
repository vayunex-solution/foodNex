'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Megaphone,
  MessageCircle,
  Mail,
  Users,
  Download,
  Copy,
  Search,
  CheckCircle2,
  QrCode,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Ltr } from '@/components/layout/Ltr';
import { useFormatDate } from '@/hooks/useFormatDate';

interface MarketingContact {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  whatsapp_opt_in: number;
  qr_guest_source: string | null;
  order_count: number;
  total_spent: number;
  last_order_at: string | null;
  created_at: string;
  updated_at: string;
}

interface AudienceSummary {
  total: number;
  whatsapp_opted_in: number;
  with_email: number;
  qr_guests: number;
}

type SegmentFilter = 'all' | 'whatsapp' | 'email' | 'qr';

interface CampaignState {
  id: string;
  status: 'running' | 'completed' | 'stopped' | 'error';
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  current_name: string | null;
  current_index: number;
  next_send_at: string | null;
  delay_mode: string;
  error: string | null;
  started_at: string;
  finished_at: string | null;
  recent_logs: Array<{
    name: string;
    phone: string;
    status: 'sent' | 'failed' | 'skipped';
    detail?: string;
    at: string;
  }>;
}

export default function MarketingPage() {
  const { formatDateTime: fmt } = useFormatDate();
  const [contacts, setContacts] = useState<MarketingContact[]>([]);
  const [summary, setSummary] = useState<AudienceSummary>({
    total: 0,
    whatsapp_opted_in: 0,
    with_email: 0,
    qr_guests: 0,
  });
  const [loading, setLoading] = useState(true);
  const [segment, setSegment] = useState<SegmentFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [campaignMessage, setCampaignMessage] = useState(
    'Hi {{name}}, thank you for visiting us! Show this message on your next visit for a special treat.',
  );
  const [startingCampaign, setStartingCampaign] = useState(false);
  const [stoppingCampaign, setStoppingCampaign] = useState(false);
  const [campaign, setCampaign] = useState<CampaignState | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadCampaignStatus = useCallback(async () => {
    try {
      const { data } = await api.get('/marketing/whatsapp-campaign/status');
      if (data?.campaign) {
        setCampaign(data.campaign);
      }
    } catch {
      // Ignore polling error if user lacks whatsapp.use permission
    }
  }, []);

  const loadAudience = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/marketing/audience');
      setContacts(Array.isArray(data?.contacts) ? data.contacts : []);
      if (data?.summary) setSummary(data.summary);
    } catch {
      toast.error('Could not load marketing contacts');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadAudience();
      void loadCampaignStatus();
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAudience, loadCampaignStatus]);

  useEffect(() => {
    if (campaign?.status !== 'running') return;
    const poll = window.setInterval(() => {
      void loadCampaignStatus();
    }, 2000);
    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [campaign?.status, loadCampaignStatus]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (segment === 'whatsapp' && !(Number(c.whatsapp_opt_in) === 1 && c.phone)) return false;
      if (segment === 'email' && !c.email) return false;
      if (segment === 'qr' && c.qr_guest_source !== 'qr_menu') return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
      );
    });
  }, [contacts, segment, search]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllOptedIn = () => {
    const optedIds = filtered
      .filter((c) => Number(c.whatsapp_opt_in) === 1 && Boolean(c.phone))
      .map((c) => c.id);
    setSelectedIds(optedIds);
    toast.success(`Selected ${optedIds.length} WhatsApp opted-in contacts`);
  };

  const exportCsv = () => {
    const headers = ['Name', 'Phone', 'Email', 'WhatsApp Opt-In', 'Source', 'Orders', 'Total Spent', 'Last Updated'];
    const lines = [
      headers.join(','),
      ...filtered.map((c) =>
        [
          `"${String(c.name || '').replace(/"/g, '""')}"`,
          `"${String(c.phone || '').replace(/"/g, '""')}"`,
          `"${String(c.email || '').replace(/"/g, '""')}"`,
          Number(c.whatsapp_opt_in) === 1 ? 'Yes' : 'No',
          c.qr_guest_source === 'qr_menu' ? 'QR Menu' : 'POS',
          c.order_count || 0,
          Number(c.total_spent || 0).toFixed(2),
          `"${c.updated_at || ''}"`,
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `foodnex-marketing-audience-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} contacts`);
  };

  const copyEmails = () => {
    const emails = Array.from(
      new Set(filtered.map((c) => (c.email || '').trim()).filter(Boolean)),
    );
    if (emails.length === 0) {
      toast.error('No email addresses in current filter');
      return;
    }
    void navigator.clipboard.writeText(emails.join(', '));
    toast.success(`Copied ${emails.length} emails for campaign`);
  };

  const selectedOptedInIds = useMemo(() => {
    const optedSet = new Set(
      contacts.filter((c) => Number(c.whatsapp_opt_in) === 1 && Boolean(c.phone)).map((c) => c.id),
    );
    return selectedIds.filter((id) => optedSet.has(id));
  }, [contacts, selectedIds]);

  const startSafeCampaign = async () => {
    const idsToSend = selectedOptedInIds;
    if (idsToSend.length === 0) {
      toast.error('Select at least 1 WhatsApp Opted-In guest first');
      return;
    }
    if (!campaignMessage.trim()) {
      toast.error('Please enter a campaign message');
      return;
    }
    setStartingCampaign(true);
    try {
      const { data } = await api.post('/marketing/whatsapp-campaign/start', {
        customer_ids: idsToSend,
        message: campaignMessage.trim(),
      });
      if (data?.campaign) {
        setCampaign(data.campaign);
        setComposerOpen(false);
        toast.success('Safe background campaign started! You can switch tabs freely.');
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Failed to start WhatsApp campaign';
      toast.error(msg);
    } finally {
      setStartingCampaign(false);
    }
  };

  const stopSafeCampaign = async () => {
    setStoppingCampaign(true);
    try {
      const { data } = await api.post('/marketing/whatsapp-campaign/stop');
      if (data?.campaign) setCampaign(data.campaign);
      toast.success('Campaign stopped');
    } catch {
      toast.error('Could not stop campaign');
    } finally {
      setStoppingCampaign(false);
    }
  };

  const processedCount = campaign ? campaign.sent + campaign.failed + campaign.skipped : 0;
  const progressPct =
    campaign && campaign.total > 0 ? Math.min(100, Math.round((processedCount / campaign.total) * 100)) : 0;
  const nextSendSeconds =
    campaign?.status === 'running' && campaign.next_send_at
      ? Math.max(0, Math.ceil((new Date(campaign.next_send_at).getTime() - nowMs) / 1000))
      : 0;

  return (
    <div className="space-y-4 p-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <Megaphone className="size-6 text-primary" /> Marketing &amp; Guest Audience
          </h1>
          <p className="text-sm text-muted-foreground">
            Saved QR Menu guests, Google emails, WhatsApp numbers &amp; opt-in consents for future campaigns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadAudience()} disabled={loading}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={selectAllOptedIn}>
            <CheckCircle2 className="size-4" /> Select Opted-In
          </Button>
          <Button
            size="sm"
            onClick={() => setComposerOpen((prev) => !prev)}
            disabled={campaign?.status === 'running'}
          >
            <Send className="size-4" /> WhatsApp Safe Campaign
            {selectedOptedInIds.length > 0 ? ` (${selectedOptedInIds.length})` : ''}
          </Button>
          <Button variant="outline" size="sm" onClick={copyEmails}>
            <Mail className="size-4" /> Copy Emails
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="size-4" /> Export CSV (Cloud API)
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
        <strong className="inline-flex items-center gap-1">
          <ShieldCheck className="size-3.5" /> Human-Like Anti-Ban Mode Active:
        </strong>{' '}
        Campaigns run safely in the background with randomized <strong>18–42s delays</strong>, a{' '}
        <strong>60–90s break every 10 messages</strong>, and a <strong>50 opted-in guest batch cap</strong> so your WhatsApp number stays safe. You can switch tabs while it runs.
      </div>

      {campaign && (
        <Card className="border-primary/30 bg-primary/[0.02]">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  {campaign.status === 'running' ? (
                    <Loader2 className="size-4 animate-spin text-primary" />
                  ) : (
                    <MessageCircle className="size-4 text-emerald-600" />
                  )}
                  WhatsApp Background Campaign
                  <Badge
                    variant={
                      campaign.status === 'running'
                        ? 'default'
                        : campaign.status === 'completed'
                          ? 'secondary'
                          : 'destructive'
                    }
                  >
                    {campaign.status === 'running'
                      ? 'Running in Background'
                      : campaign.status === 'completed'
                        ? 'Completed'
                        : campaign.status === 'stopped'
                          ? 'Stopped'
                          : 'Paused / Error'}
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs">
                  {campaign.delay_mode} • Started {fmt(campaign.started_at)}
                  {campaign.error ? ` • ${campaign.error}` : ''}
                </CardDescription>
              </div>
              {campaign.status === 'running' && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => void stopSafeCampaign()}
                  disabled={stoppingCampaign}
                >
                  <Square className="size-3.5" /> Stop Campaign
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium">
                <span>
                  Progress: {processedCount} / {campaign.total} guests ({progressPct}%)
                </span>
                <span className="text-muted-foreground">
                  {campaign.status === 'running' && campaign.current_name
                    ? `Current: ${campaign.current_name}${nextSendSeconds > 0 ? ` • Next send in ${nextSendSeconds}s` : ' • Sending...'}`
                    : campaign.finished_at
                      ? `Finished ${fmt(campaign.finished_at)}`
                      : ''}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="rounded-md border bg-background p-2">
                <div className="text-muted-foreground">Sent</div>
                <div className="text-base font-semibold text-emerald-600">{campaign.sent}</div>
              </div>
              <div className="rounded-md border bg-background p-2">
                <div className="text-muted-foreground">Failed</div>
                <div className="text-base font-semibold text-red-600">{campaign.failed}</div>
              </div>
              <div className="rounded-md border bg-background p-2">
                <div className="text-muted-foreground">Skipped</div>
                <div className="text-base font-semibold text-amber-600">{campaign.skipped}</div>
              </div>
              <div className="rounded-md border bg-background p-2">
                <div className="text-muted-foreground">Remaining</div>
                <div className="text-base font-semibold">
                  {Math.max(0, campaign.total - processedCount)}
                </div>
              </div>
            </div>

            {campaign.recent_logs.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Delivery &amp; Failure Report ({campaign.recent_logs.length})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-[11px]"
                      onClick={() => {
                        const headers = ['Name', 'Phone', 'Status', 'Reason', 'Time'];
                        const rows = campaign.recent_logs.map((l) =>
                          [
                            `"${String(l.name || '').replace(/"/g, '""')}"`,
                            `"${String(l.phone || '').replace(/"/g, '""')}"`,
                            l.status,
                            `"${String(l.detail || (l.status === 'sent' ? 'Delivered' : '')).replace(/"/g, '""')}"`,
                            `"${l.at || ''}"`,
                          ].join(','),
                        );
                        const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
                          type: 'text/csv;charset=utf-8;',
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `whatsapp-campaign-report-${campaign.id}.csv`;
                        a.click();
                        URL.revokeObjectURL(url);
                        toast.success('Campaign report CSV downloaded');
                      }}
                    >
                      <Download className="size-3" /> Download Report (CSV)
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-[11px]"
                      onClick={async () => {
                        try {
                          const { data } = await api.post('/marketing/whatsapp-campaign/report');
                          if (data?.sent_to_admin) {
                            toast.success('Report sent to Admin Panel!');
                          } else {
                            const r = data?.report;
                            const lines = [
                              `WhatsApp Campaign Report (${r?.store_name || 'FoodNex'})`,
                              `Campaign: ${r?.campaign_id} | Status: ${r?.status}`,
                              `Sent: ${r?.sent} | Failed: ${r?.failed} | Skipped: ${r?.skipped} / ${r?.total}`,
                              `WA State: ${r?.whatsapp_state}${r?.whatsapp_last_error ? ` (${r.whatsapp_last_error})` : ''}`,
                              '',
                              'Failure Breakdown:',
                              ...Object.entries(r?.failure_summary || {}).map(
                                ([reason, count]) => `- ${reason}: ${count}`,
                              ),
                            ];
                            await navigator.clipboard.writeText(lines.join('\n')).catch(() => {});
                            toast.success('Report copied! Paste it in email/WhatsApp support.');
                          }
                        } catch {
                          toast.error('Could not generate campaign report');
                        }
                      }}
                    >
                      <Mail className="size-3" /> Send / Copy Report
                    </Button>
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto rounded-md border bg-background divide-y text-xs">
                  {campaign.recent_logs.map((log, idx) => (
                    <div
                      key={`${log.phone}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span>
                          {log.status === 'sent' ? '✅' : log.status === 'skipped' ? '⏭️' : '❌'}
                        </span>
                        <span className="font-medium truncate">{log.name}</span>
                        <span className="text-muted-foreground font-mono text-[11px]">
                          {log.phone}
                        </span>
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          log.status === 'failed'
                            ? 'text-red-600 dark:text-red-400'
                            : log.status === 'skipped'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {log.status === 'sent'
                          ? 'Sent'
                          : log.detail || 'Failed (unknown reason)'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {composerOpen && (
        <Card className="border-emerald-200 dark:border-emerald-900/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-emerald-600" /> Compose Safe WhatsApp Campaign
            </CardTitle>
            <CardDescription className="text-xs">
              Selected: <strong>{selectedOptedInIds.length}</strong> opted-in guest(s) (max 50 per batch). Use{' '}
              <code>{'{{name}}'}</code> to personalize every message naturally.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setCampaignMessage(
                    'Hi {{name}}, weekend special is live! Visit us today or scan your table QR for 10% off on your order.',
                  )
                }
              >
                Weekend Offer
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setCampaignMessage(
                    'Hello {{name}}, thank you for dining with us recently! We would love to welcome you back soon.',
                  )
                }
              >
                Thank You Note
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCampaignMessage((prev) => `${prev} {{name}}`)}
              >
                + Insert {'{{name}}'}
              </Button>
            </div>

            <textarea
              value={campaignMessage}
              onChange={(e) => setCampaignMessage(e.target.value)}
              rows={3}
              placeholder="Write a friendly, personalized message using {{name}}..."
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Estimated time for {selectedOptedInIds.length} guests: ~
                {Math.max(1, Math.round((selectedOptedInIds.length * 30) / 60))} min (human-like pacing).
              </p>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setComposerOpen(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={() => void startSafeCampaign()}
                  disabled={startingCampaign || selectedOptedInIds.length === 0}
                >
                  {startingCampaign ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  Start Safe Campaign ({selectedOptedInIds.length})
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Users className="size-4" /> Total Contacts
            </CardDescription>
            <CardTitle className="text-2xl">{summary.total}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <MessageCircle className="size-4" /> WhatsApp Opted-In
            </CardDescription>
            <CardTitle className="text-2xl text-emerald-700 dark:text-emerald-400">
              {summary.whatsapp_opted_in}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400">
              <Mail className="size-4" /> Saved Emails (Gmail)
            </CardDescription>
            <CardTitle className="text-2xl text-blue-700 dark:text-blue-400">
              {summary.with_email}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <QrCode className="size-4" /> QR Menu Guests
            </CardDescription>
            <CardTitle className="text-2xl">{summary.qr_guests}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `All (${summary.total})`],
                  ['whatsapp', `WhatsApp Opt-In (${summary.whatsapp_opted_in})`],
                  ['email', `Gmail / Email (${summary.with_email})`],
                  ['qr', `QR Guests (${summary.qr_guests})`],
                ] as const
              ).map(([key, label]) => (
                <Button
                  key={key}
                  variant={segment === key ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setSegment(key)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, email..."
                className="pl-8"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              {loading ? 'Loading contacts...' : 'No contacts match this filter yet.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={selectedIds.length > 0 && selectedIds.length === filtered.length}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? filtered.map((c) => c.id) : [])
                      }
                    />
                  </TableHead>
                  <TableHead>Guest Name</TableHead>
                  <TableHead>WhatsApp / Phone</TableHead>
                  <TableHead>Email (Google)</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>WhatsApp Consent</TableHead>
                  <TableHead>Orders</TableHead>
                  <TableHead>Last Seen</TableHead>
                  <TableHead className="text-right">Copy</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(c.id)}
                        onChange={() => toggleSelect(c.id)}
                      />
                    </TableCell>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell>
                      <Ltr>{c.phone || '—'}</Ltr>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{c.email || '—'}</TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {c.qr_guest_source === 'qr_menu' ? 'QR Menu' : 'POS'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {Number(c.whatsapp_opt_in) === 1 ? (
                        <Badge className="bg-emerald-600 text-white">
                          <CheckCircle2 className="size-3 mr-1" /> Opted In
                        </Badge>
                      ) : (
                        <Badge variant="secondary">No</Badge>
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {c.order_count} ({Number(c.total_spent || 0).toFixed(0)})
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {fmt(c.last_order_at || c.updated_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      {c.phone || c.email ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            void navigator.clipboard.writeText(c.phone || c.email || '');
                            toast.success('Copied');
                          }}
                        >
                          <Copy className="size-3.5" />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
