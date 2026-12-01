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
  Send,
  Search,
  CheckCircle2,
  QrCode,
  Loader2,
  RotateCcw,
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
  const [campaignText, setCampaignText] = useState(
    'Hi {{name}}! Special offer for you today — show this message on your next visit for a surprise treat!',
  );
  const [sending, setSending] = useState(false);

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
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadAudience]);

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

  const sendWhatsAppCampaign = async () => {
    if (selectedIds.length === 0) {
      toast.error('Select at least one WhatsApp opted-in contact');
      return;
    }
    if (!campaignText.trim()) {
      toast.error('Enter a campaign message');
      return;
    }
    setSending(true);
    try {
      const { data } = await api.post('/marketing/whatsapp-send', {
        customer_ids: selectedIds,
        message: campaignText,
      });
      toast.success(`Sent: ${data?.sent ?? 0}, Failed/Skipped: ${data?.failed ?? 0}`);
      setComposerOpen(false);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not send campaign';
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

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
          <Button variant="outline" size="sm" onClick={copyEmails}>
            <Mail className="size-4" /> Copy Emails
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="size-4" /> Export CSV
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (selectedIds.length === 0) selectAllOptedIn();
              setComposerOpen((o) => !o);
            }}
          >
            <Send className="size-4" /> WhatsApp Campaign
          </Button>
        </div>
      </div>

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

      {composerOpen && (
        <Card className="border-primary/40">
          <CardHeader>
            <CardTitle className="text-base">Send WhatsApp Marketing Message</CardTitle>
            <CardDescription>
              Sending to <strong>{selectedIds.length}</strong> selected opted-in contact(s). Use{' '}
              <code>{'{{name}}'}</code> to personalize.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <textarea
              rows={3}
              value={campaignText}
              onChange={(e) => setCampaignText(e.target.value)}
              placeholder="Write your WhatsApp offer or update..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="outline" size="sm" onClick={selectAllOptedIn}>
                Select All Opted-In ({summary.whatsapp_opted_in})
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => setComposerOpen(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={() => void sendWhatsAppCampaign()} disabled={sending}>
                  {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send Now
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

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
