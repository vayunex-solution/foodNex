'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import {
  BedDouble,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Utensils,
  Wrench,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface HotelStay {
  id: string;
  stay_number: string;
  room_id: string;
  room_number: string;
  guest_name: string;
  guest_phone: string;
  guest_email: string | null;
  id_proof_type: string | null;
  id_proof_number: string | null;
  company_gstin: string | null;
  adults: number;
  children: number;
  stay_type: 'night' | 'hourly';
  check_in_at: string;
  expected_check_out_at: string;
  actual_check_out_at: string | null;
  room_rate: number;
  nights_or_hours: number;
  gst_rate: number;
  advance_paid: number;
  discount_amount: number;
  payment_mode: string | null;
  status: 'reserved' | 'checked_in' | 'checked_out' | 'cancelled';
}

interface FolioData {
  stay: HotelStay;
  extra_charges: Array<{
    id: string;
    category: string;
    description: string;
    amount: number;
    gst_amount: number;
    created_at: string;
  }>;
  pos_orders: Array<{
    id: string;
    order_number: string;
    total: number;
    status: string;
    payment_status: string;
    created_at: string;
  }>;
  breakdown: {
    room_subtotal: number;
    gst_rate: number;
    room_gst: number;
    extras_subtotal: number;
    extras_gst: number;
    pos_food_total: number;
    pos_food_unpaid: number;
    discount: number;
    grand_total: number;
    advance_paid: number;
    balance_due: number;
  };
}

interface HotelRoom {
  id: string;
  room_number: string;
  floor: string;
  room_type: string;
  base_rate: number;
  hourly_rate: number;
  max_occupancy: number;
  status: 'available' | 'occupied' | 'dirty' | 'maintenance';
  active_stay: FolioData | null;
}

interface HotelSummary {
  total_rooms: number;
  available: number;
  occupied: number;
  dirty: number;
  maintenance: number;
  reserved: number;
  occupancy_pct: number;
  today_revenue: number;
}

const ROOM_STATUS_STYLE: Record<
  HotelRoom['status'],
  { label: string; badge: string; border: string }
> = {
  available: {
    label: 'Available',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    border: 'border-emerald-200 dark:border-emerald-900/50',
  },
  occupied: {
    label: 'Occupied',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
    border: 'border-blue-300 dark:border-blue-800',
  },
  dirty: {
    label: 'Housekeeping',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    border: 'border-amber-300 dark:border-amber-900/60',
  },
  maintenance: {
    label: 'Maintenance',
    badge: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    border: 'border-slate-300 dark:border-slate-700',
  },
};

export default function HotelNexPage() {
  const [tab, setTab] = useState<'rack' | 'stays' | 'police'>('rack');
  const [loading, setLoading] = useState(true);
  const [rooms, setRooms] = useState<HotelRoom[]>([]);
  const [stays, setStays] = useState<FolioData[]>([]);
  const [summary, setSummary] = useState<HotelSummary>({
    total_rooms: 0,
    available: 0,
    occupied: 0,
    dirty: 0,
    maintenance: 0,
    reserved: 0,
    occupancy_pct: 0,
    today_revenue: 0,
  });
  const [stayFilter, setStayFilter] = useState<'all' | 'checked_in' | 'reserved' | 'checked_out'>('all');
  const [search, setSearch] = useState('');

  // Add Room Dialog
  const [addRoomOpen, setAddRoomOpen] = useState(false);
  const [roomForm, setRoomForm] = useState({
    room_number: '',
    floor: '1st Floor',
    room_type: 'Deluxe',
    base_rate: '1800',
    hourly_rate: '700',
    max_occupancy: '2',
  });
  const [savingRoom, setSavingRoom] = useState(false);

  // Check-In / Reservation Dialog
  const [checkInRoom, setCheckInRoom] = useState<HotelRoom | null>(null);
  const [checkInMode, setCheckInMode] = useState<'checked_in' | 'reserved'>('checked_in');
  const [checkInForm, setCheckInForm] = useState({
    guest_name: '',
    guest_phone: '',
    id_proof_type: 'Aadhaar',
    id_proof_number: '',
    company_gstin: '',
    adults: '2',
    children: '0',
    stay_type: 'night' as 'night' | 'hourly',
    nights_or_hours: '1',
    room_rate: '1800',
    advance_paid: '0',
    payment_mode: 'cash',
    notes: '',
  });
  const [submittingCheckIn, setSubmittingCheckIn] = useState(false);

  // Folio & Check-Out Dialog
  const [activeFolio, setActiveFolio] = useState<FolioData | null>(null);
  const [chargeDesc, setChargeDesc] = useState('');
  const [chargeCategory, setChargeCategory] = useState('extra_bed');
  const [chargeAmount, setChargeAmount] = useState('');
  const [addingCharge, setAddingCharge] = useState(false);
  const [checkoutDiscount, setCheckoutDiscount] = useState('0');
  const [checkoutMode, setCheckoutMode] = useState('cash');
  const [checkingOut, setCheckingOut] = useState(false);
  const [lastWhatsappInvoice, setLastWhatsappInvoice] = useState<{
    phone: string;
    text: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [roomsRes, staysRes] = await Promise.all([
        api.get('/hotel/rooms'),
        api.get('/hotel/stays'),
      ]);
      setRooms(roomsRes.data?.rooms || []);
      if (roomsRes.data?.summary) setSummary(roomsRes.data.summary);
      setStays(staysRes.data?.stays || []);
    } catch {
      toast.error('Failed to load HotelNex PMS data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const openCheckInModal = (room: HotelRoom, mode: 'checked_in' | 'reserved') => {
    setCheckInRoom(room);
    setCheckInMode(mode);
    setCheckInForm({
      guest_name: '',
      guest_phone: '',
      id_proof_type: 'Aadhaar',
      id_proof_number: '',
      company_gstin: '',
      adults: String(room.max_occupancy || 2),
      children: '0',
      stay_type: 'night',
      nights_or_hours: '1',
      room_rate: String(room.base_rate || 1500),
      advance_paid: '0',
      payment_mode: 'cash',
      notes: '',
    });
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomForm.room_number.trim()) return;
    setSavingRoom(true);
    try {
      await api.post('/hotel/rooms', {
        room_number: roomForm.room_number.trim(),
        floor: roomForm.floor.trim() || '1st Floor',
        room_type: roomForm.room_type.trim() || 'Deluxe',
        base_rate: Number(roomForm.base_rate) || 1500,
        hourly_rate: Number(roomForm.hourly_rate) || 600,
        max_occupancy: Number(roomForm.max_occupancy) || 2,
      });
      toast.success(`Room ${roomForm.room_number.trim()} added!`);
      setAddRoomOpen(false);
      setRoomForm({
        room_number: '',
        floor: '1st Floor',
        room_type: 'Deluxe',
        base_rate: '1800',
        hourly_rate: '700',
        max_occupancy: '2',
      });
      await loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'Could not add room');
    } finally {
      setSavingRoom(false);
    }
  };

  const updateRoomStatus = async (roomId: string, status: HotelRoom['status']) => {
    try {
      await api.patch(`/hotel/rooms/${roomId}/status`, { status });
      toast.success(`Room marked ${ROOM_STATUS_STYLE[status].label}`);
      await loadData();
    } catch {
      toast.error('Could not update room status');
    }
  };

  const handleCheckInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInRoom) return;
    setSubmittingCheckIn(true);
    try {
      await api.post('/hotel/stays/check-in', {
        room_id: checkInRoom.id,
        status: checkInMode,
        guest_name: checkInForm.guest_name.trim(),
        guest_phone: checkInForm.guest_phone.trim(),
        id_proof_type: checkInForm.id_proof_type,
        id_proof_number: checkInForm.id_proof_number.trim(),
        company_gstin: checkInForm.company_gstin.trim(),
        adults: Number(checkInForm.adults) || 1,
        children: Number(checkInForm.children) || 0,
        stay_type: checkInForm.stay_type,
        nights_or_hours: Number(checkInForm.nights_or_hours) || 1,
        room_rate: Number(checkInForm.room_rate) || checkInRoom.base_rate,
        advance_paid: Number(checkInForm.advance_paid) || 0,
        payment_mode: checkInForm.payment_mode,
        notes: checkInForm.notes.trim(),
      });
      toast.success(
        checkInMode === 'reserved'
          ? `Reservation created for Room ${checkInRoom.room_number}`
          : `Checked in ${checkInForm.guest_name.trim()} to Room ${checkInRoom.room_number}`,
      );
      setCheckInRoom(null);
      await loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'Check-in failed');
    } finally {
      setSubmittingCheckIn(false);
    }
  };

  const convertReservationToCheckIn = async (stayId: string) => {
    try {
      await api.post(`/hotel/stays/${stayId}/convert-checkin`);
      toast.success('Guest checked in!');
      await loadData();
    } catch {
      toast.error('Could not convert reservation');
    }
  };

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFolio) return;
    const amt = Number(chargeAmount);
    if (!chargeDesc.trim() || !Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter charge description and valid amount');
      return;
    }
    setAddingCharge(true);
    try {
      const res = await api.post(`/hotel/stays/${activeFolio.stay.id}/charges`, {
        category: chargeCategory,
        description: chargeDesc.trim(),
        amount: amt,
      });
      if (res.data?.folio) setActiveFolio(res.data.folio);
      setChargeDesc('');
      setChargeAmount('');
      toast.success('Charge added to Room Folio');
      await loadData();
    } catch {
      toast.error('Failed to add charge');
    } finally {
      setAddingCharge(false);
    }
  };

  const handleCheckOut = async () => {
    if (!activeFolio) return;
    setCheckingOut(true);
    try {
      const discount = Math.max(0, Number(checkoutDiscount) || 0);
      const res = await api.post(`/hotel/stays/${activeFolio.stay.id}/check-out`, {
        payment_mode: checkoutMode,
        discount_amount: discount,
      });
      if (res.data?.folio) setActiveFolio(res.data.folio);
      if (res.data?.whatsapp_text) {
        setLastWhatsappInvoice({
          phone: activeFolio.stay.guest_phone.replace(/\D/g, ''),
          text: res.data.whatsapp_text,
        });
      }
      toast.success(`Checked out Room ${activeFolio.stay.room_number}! Room marked for Housekeeping.`);
      await loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'Check-out failed');
    } finally {
      setCheckingOut(false);
    }
  };

  const exportPoliceRegister = async () => {
    try {
      const res = await api.get('/hotel/police-register/export', { responseType: 'blob' });
      const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `HotelNex-Police-Guest-Register-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
      toast.success('Police Guest Register CSV downloaded!');
    } catch {
      toast.error('Failed to export guest register');
    }
  };

  const filteredStays = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stays.filter((f) => {
      if (stayFilter !== 'all' && f.stay.status !== stayFilter) return false;
      if (!q) return true;
      return (
        f.stay.guest_name.toLowerCase().includes(q) ||
        f.stay.guest_phone.toLowerCase().includes(q) ||
        f.stay.room_number.toLowerCase().includes(q) ||
        f.stay.stay_number.toLowerCase().includes(q) ||
        (f.stay.id_proof_number || '').toLowerCase().includes(q)
      );
    });
  }, [stays, stayFilter, search]);

  const floors = useMemo(() => {
    const map = new Map<string, HotelRoom[]>();
    for (const r of rooms) {
      const key = r.floor || '1st Floor';
      const list = map.get(key) || [];
      list.push(r);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [rooms]);

  const previewRate = Number(checkInForm.room_rate) || 0;
  const previewGst = previewRate > 7500 ? 18 : previewRate > 0 ? 12 : 0;

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 text-foreground">
            <BedDouble className="size-6 text-blue-600" /> HotelNex PMS — Front Desk &amp; Rooms
          </h1>
          <p className="text-sm text-muted-foreground">
            Room Rack, Walk-In Check-In, Unified Room Folio (Room + Food), &amp; Police Guest Register.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void loadData()} disabled={loading}>
            {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => void exportPoliceRegister()}>
            <FileSpreadsheet className="size-4" /> Police Register CSV
          </Button>
          <Button size="sm" onClick={() => setAddRoomOpen(true)}>
            <Plus className="size-4" /> Add Room
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Rooms</CardDescription>
            <CardTitle className="text-2xl">{summary.total_rooms}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-emerald-700 dark:text-emerald-400">Available</CardDescription>
            <CardTitle className="text-2xl text-emerald-700 dark:text-emerald-400">
              {summary.available}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-blue-700 dark:text-blue-400">Occupied</CardDescription>
            <CardTitle className="text-2xl text-blue-700 dark:text-blue-400">
              {summary.occupied}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="text-amber-700 dark:text-amber-400">Housekeeping</CardDescription>
            <CardTitle className="text-2xl text-amber-700 dark:text-amber-400">
              {summary.dirty}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Occupancy</CardDescription>
            <CardTitle className="text-2xl">{summary.occupancy_pct}%</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Today&apos;s Room Rev</CardDescription>
            <CardTitle className="text-2xl">₹{summary.today_revenue.toFixed(0)}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
        {(
          [
            ['rack', 'Room Rack', Building2],
            ['stays', `Stays & Bookings (${stays.length})`, CalendarCheck],
            ['police', 'Guest Register (Police)', ShieldCheck],
          ] as const
        ).map(([key, label, Icon]) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? 'default' : 'ghost'}
            onClick={() => setTab(key)}
          >
            <Icon className="size-4" /> {label}
          </Button>
        ))}
      </div>

      {/* Tab 1: Room Rack */}
      {tab === 'rack' && (
        <div className="space-y-6">
          {rooms.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <BedDouble className="size-10 mx-auto text-muted-foreground" />
                <p className="text-sm font-medium">No hotel rooms configured yet.</p>
                <Button size="sm" onClick={() => setAddRoomOpen(true)}>
                  <Plus className="size-4" /> Add Your First Room
                </Button>
              </CardContent>
            </Card>
          ) : (
            floors.map(([floorName, floorRooms]) => (
              <div key={floorName} className="space-y-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  {floorName} ({floorRooms.length} Rooms)
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {floorRooms.map((room) => {
                    const style = ROOM_STATUS_STYLE[room.status];
                    const stay = room.active_stay?.stay;
                    const due = room.active_stay?.breakdown.balance_due ?? 0;
                    return (
                      <Card key={room.id} className={`border-2 ${style.border}`}>
                        <CardHeader className="pb-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <CardTitle className="text-lg">Room {room.room_number}</CardTitle>
                              <CardDescription className="text-xs">
                                {room.room_type} · ₹{room.base_rate}/night
                              </CardDescription>
                            </div>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${style.badge}`}
                            >
                              {style.label}
                            </span>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3 text-xs">
                          {room.status === 'occupied' && stay ? (
                            <div className="rounded-lg bg-muted/60 p-2.5 space-y-1">
                              <div className="font-bold text-foreground">{stay.guest_name}</div>
                              <div className="text-muted-foreground">{stay.guest_phone}</div>
                              <div className="flex items-center justify-between pt-1">
                                <span>
                                  {stay.nights_or_hours} {stay.stay_type === 'hourly' ? 'hr' : 'night'}
                                </span>
                                <span className="font-bold text-blue-700 dark:text-blue-400">
                                  Due: ₹{due.toFixed(0)}
                                </span>
                              </div>
                            </div>
                          ) : stay?.status === 'reserved' ? (
                            <div className="rounded-lg bg-purple-50 dark:bg-purple-950/30 p-2.5 space-y-1">
                              <div className="font-bold text-purple-900 dark:text-purple-200">
                                Reserved: {stay.guest_name}
                              </div>
                              <div className="text-purple-700 dark:text-purple-300">
                                {stay.guest_phone}
                              </div>
                            </div>
                          ) : null}

                          <div className="flex flex-wrap items-center gap-1.5">
                            {room.status === 'available' && (
                              <>
                                <Button
                                  size="sm"
                                  className="flex-1"
                                  onClick={() => openCheckInModal(room, 'checked_in')}
                                >
                                  <KeyRound className="size-3.5" /> Check-In
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openCheckInModal(room, 'reserved')}
                                >
                                  Reserve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Mark Maintenance"
                                  onClick={() => void updateRoomStatus(room.id, 'maintenance')}
                                >
                                  <Wrench className="size-3.5" />
                                </Button>
                              </>
                            )}
                            {room.status === 'occupied' && room.active_stay && (
                              <Button
                                size="sm"
                                className="w-full"
                                onClick={() => {
                                  setLastWhatsappInvoice(null);
                                  setCheckoutDiscount(String(room.active_stay?.stay.discount_amount || 0));
                                  setActiveFolio(room.active_stay);
                                }}
                              >
                                Folio &amp; Check-Out
                              </Button>
                            )}
                            {room.status === 'dirty' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full border-emerald-500 text-emerald-700"
                                onClick={() => void updateRoomStatus(room.id, 'available')}
                              >
                                <Sparkles className="size-3.5" /> Mark Clean (Ready)
                              </Button>
                            )}
                            {room.status === 'maintenance' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full"
                                onClick={() => void updateRoomStatus(room.id, 'available')}
                              >
                                <CheckCircle2 className="size-3.5" /> Mark Available
                              </Button>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Stays & Bookings */}
      {tab === 'stays' && (
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'checked_in', 'reserved', 'checked_out'] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={stayFilter === st ? 'default' : 'outline'}
                    onClick={() => setStayFilter(st)}
                  >
                    {st === 'all'
                      ? 'All'
                      : st === 'checked_in'
                        ? 'Checked-In'
                        : st === 'reserved'
                          ? 'Reserved'
                          : 'Checked-Out'}
                  </Button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="size-4 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search guest, phone, room..."
                  className="pl-8"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Stay #</TableHead>
                  <TableHead>Room</TableHead>
                  <TableHead>Guest</TableHead>
                  <TableHead>Tariff + Food</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStays.map((f) => (
                  <TableRow key={f.stay.id}>
                    <TableCell className="font-mono text-xs">{f.stay.stay_number}</TableCell>
                    <TableCell className="font-bold">Room {f.stay.room_number}</TableCell>
                    <TableCell>
                      <div className="font-medium">{f.stay.guest_name}</div>
                      <div className="text-xs text-muted-foreground">{f.stay.guest_phone}</div>
                    </TableCell>
                    <TableCell>₹{f.breakdown.grand_total.toFixed(0)}</TableCell>
                    <TableCell className="font-semibold">₹{f.breakdown.balance_due.toFixed(0)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {f.stay.status.replace('_', ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right space-x-2">
                      {f.stay.status === 'reserved' && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void convertReservationToCheckIn(f.stay.id)}
                        >
                          <UserCheck className="size-3.5" /> Check-In Now
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setLastWhatsappInvoice(null);
                          setCheckoutDiscount(String(f.stay.discount_amount || 0));
                          setActiveFolio(f);
                        }}
                      >
                        Open Folio
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Tab 3: Police Guest Register */}
      {tab === 'police' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Police Guest Register &amp; ID Records</CardTitle>
              <CardDescription>
                Download 1-click CSV for local Police Station / C-Form compliance.
              </CardDescription>
            </div>
            <Button size="sm" onClick={() => void exportPoliceRegister()}>
              <Download className="size-4" /> Export CSV
            </Button>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Stay #</TableHead>
                  <TableHead>Room</TableHead>
                  <TableHead>Guest Name &amp; Phone</TableHead>
                  <TableHead>ID Proof</TableHead>
                  <TableHead>GSTIN</TableHead>
                  <TableHead>Check-In</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stays.map((f) => (
                  <TableRow key={f.stay.id}>
                    <TableCell className="font-mono text-xs">{f.stay.stay_number}</TableCell>
                    <TableCell className="font-bold">Room {f.stay.room_number}</TableCell>
                    <TableCell>
                      <div className="font-medium">{f.stay.guest_name}</div>
                      <div className="text-xs text-muted-foreground">{f.stay.guest_phone}</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {f.stay.id_proof_type || 'Aadhaar'}:{' '}
                      <span className="font-mono">{f.stay.id_proof_number || '—'}</span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{f.stay.company_gstin || '—'}</TableCell>
                    <TableCell className="text-xs">
                      {new Date(f.stay.check_in_at).toLocaleString('en-IN')}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {f.stay.status.replace('_', ' ')}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Add Room Modal */}
      <Dialog open={addRoomOpen} onOpenChange={setAddRoomOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Hotel Room</DialogTitle>
            <DialogDescription>Configure room number, floor, category &amp; tariff.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateRoom} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold">Room Number *</label>
                <Input
                  required
                  value={roomForm.room_number}
                  onChange={(e) => setRoomForm({ ...roomForm, room_number: e.target.value })}
                  placeholder="e.g. 101"
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Floor</label>
                <Input
                  value={roomForm.floor}
                  onChange={(e) => setRoomForm({ ...roomForm, floor: e.target.value })}
                  placeholder="1st Floor"
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Room Type</label>
                <select
                  value={roomForm.room_type}
                  onChange={(e) => setRoomForm({ ...roomForm, room_type: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="Standard">Standard</option>
                  <option value="Deluxe">Deluxe</option>
                  <option value="Super Deluxe">Super Deluxe</option>
                  <option value="Suite">Suite</option>
                  <option value="Dormitory">Dormitory</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold">Max Guests</label>
                <Input
                  type="number"
                  min={1}
                  value={roomForm.max_occupancy}
                  onChange={(e) => setRoomForm({ ...roomForm, max_occupancy: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Nightly Rate (₹)</label>
                <Input
                  type="number"
                  min={0}
                  value={roomForm.base_rate}
                  onChange={(e) => setRoomForm({ ...roomForm, base_rate: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Hourly Rate (₹)</label>
                <Input
                  type="number"
                  min={0}
                  value={roomForm.hourly_rate}
                  onChange={(e) => setRoomForm({ ...roomForm, hourly_rate: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddRoomOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingRoom}>
                {savingRoom ? 'Saving...' : 'Save Room'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Check-In / Reserve Modal */}
      <Dialog open={Boolean(checkInRoom)} onOpenChange={(o) => !o && setCheckInRoom(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {checkInMode === 'reserved' ? 'Reserve' : 'Walk-In Check-In'} — Room{' '}
              {checkInRoom?.room_number}
            </DialogTitle>
            <DialogDescription>
              Auto India Hotel GST: {previewGst}% ({previewRate > 7500 ? '> ₹7,500' : '≤ ₹7,500'})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCheckInSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold">Guest Name *</label>
                <Input
                  required
                  value={checkInForm.guest_name}
                  onChange={(e) => setCheckInForm({ ...checkInForm, guest_name: e.target.value })}
                  placeholder="Full Name"
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Mobile Number *</label>
                <Input
                  required
                  value={checkInForm.guest_phone}
                  onChange={(e) => setCheckInForm({ ...checkInForm, guest_phone: e.target.value })}
                  placeholder="10-digit mobile"
                />
              </div>
              <div>
                <label className="text-xs font-semibold">ID Proof Type</label>
                <select
                  value={checkInForm.id_proof_type}
                  onChange={(e) => setCheckInForm({ ...checkInForm, id_proof_type: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="Aadhaar">Aadhaar Card</option>
                  <option value="Passport">Passport</option>
                  <option value="Driving License">Driving License</option>
                  <option value="Voter ID">Voter ID</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold">ID Number</label>
                <Input
                  value={checkInForm.id_proof_number}
                  onChange={(e) =>
                    setCheckInForm({ ...checkInForm, id_proof_number: e.target.value })
                  }
                  placeholder="Last 4 / Full ID"
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Stay Type</label>
                <select
                  value={checkInForm.stay_type}
                  onChange={(e) => {
                    const st = e.target.value as 'night' | 'hourly';
                    setCheckInForm({
                      ...checkInForm,
                      stay_type: st,
                      room_rate: String(
                        st === 'hourly'
                          ? checkInRoom?.hourly_rate || 600
                          : checkInRoom?.base_rate || 1500,
                      ),
                    });
                  }}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="night">24-Hr Night Stay</option>
                  <option value="hourly">Hourly / Day-Use</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold">
                  {checkInForm.stay_type === 'hourly' ? 'Hours' : 'Nights'}
                </label>
                <Input
                  type="number"
                  min={1}
                  value={checkInForm.nights_or_hours}
                  onChange={(e) =>
                    setCheckInForm({ ...checkInForm, nights_or_hours: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Room Rate (₹)</label>
                <Input
                  type="number"
                  min={0}
                  value={checkInForm.room_rate}
                  onChange={(e) => setCheckInForm({ ...checkInForm, room_rate: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Advance Paid (₹)</label>
                <Input
                  type="number"
                  min={0}
                  value={checkInForm.advance_paid}
                  onChange={(e) => setCheckInForm({ ...checkInForm, advance_paid: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-semibold">Payment Mode</label>
                <select
                  value={checkInForm.payment_mode}
                  onChange={(e) => setCheckInForm({ ...checkInForm, payment_mode: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold">Company GSTIN (Optional)</label>
                <Input
                  value={checkInForm.company_gstin}
                  onChange={(e) =>
                    setCheckInForm({ ...checkInForm, company_gstin: e.target.value })
                  }
                  placeholder="22AAAAA0000A1Z5"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCheckInRoom(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submittingCheckIn}>
                {submittingCheckIn
                  ? 'Saving...'
                  : checkInMode === 'reserved'
                    ? 'Confirm Reservation'
                    : 'Confirm Check-In'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unified Room Folio & Check-Out Modal */}
      <Dialog open={Boolean(activeFolio)} onOpenChange={(o) => !o && setActiveFolio(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {activeFolio && (
            <>
              <DialogHeader>
                <DialogTitle>
                  Room {activeFolio.stay.room_number} Folio · {activeFolio.stay.stay_number}
                </DialogTitle>
                <DialogDescription>
                  Guest: <strong>{activeFolio.stay.guest_name}</strong> ({activeFolio.stay.guest_phone})
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                <div className="rounded-lg border border-border p-3 space-y-1.5 bg-muted/30">
                  <div className="flex justify-between">
                    <span>
                      Room Tariff ({activeFolio.stay.nights_or_hours}{' '}
                      {activeFolio.stay.stay_type === 'hourly' ? 'hr' : 'night'} × ₹
                      {activeFolio.stay.room_rate})
                    </span>
                    <span className="font-mono">₹{activeFolio.breakdown.room_subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Hotel GST ({activeFolio.breakdown.gst_rate}%)</span>
                    <span className="font-mono">₹{activeFolio.breakdown.room_gst.toFixed(2)}</span>
                  </div>
                  {activeFolio.extra_charges.map((c) => (
                    <div key={c.id} className="flex justify-between">
                      <span>{c.description}</span>
                      <span className="font-mono">₹{Number(c.amount).toFixed(2)}</span>
                    </div>
                  ))}
                  {activeFolio.pos_orders.length > 0 && (
                    <div className="pt-1.5 border-t border-border">
                      <div className="flex items-center gap-1.5 font-semibold text-xs text-blue-700 dark:text-blue-400 mb-1">
                        <Utensils className="size-3.5" /> Linked Room Service Orders
                      </div>
                      {activeFolio.pos_orders.map((po) => (
                        <div key={po.id} className="flex justify-between text-xs">
                          <span>
                            {po.order_number} ({po.payment_status})
                          </span>
                          <span className="font-mono">₹{Number(po.total).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-border font-bold text-base">
                    <span>Grand Total</span>
                    <span>₹{activeFolio.breakdown.grand_total.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400">
                    <span>Advance / Paid</span>
                    <span>₹{activeFolio.breakdown.advance_paid.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-blue-700 dark:text-blue-400">
                    <span>Balance Due</span>
                    <span>₹{activeFolio.breakdown.balance_due.toFixed(2)}</span>
                  </div>
                </div>

                {activeFolio.stay.status === 'checked_in' && (
                  <>
                    <form onSubmit={handleAddCharge} className="flex flex-wrap items-end gap-2">
                      <select
                        value={chargeCategory}
                        onChange={(e) => setChargeCategory(e.target.value)}
                        className="rounded-md border border-input bg-background px-2.5 py-2 text-xs"
                      >
                        <option value="extra_bed">Extra Bed</option>
                        <option value="laundry">Laundry</option>
                        <option value="minibar">Minibar</option>
                        <option value="other">Other Charge</option>
                      </select>
                      <Input
                        value={chargeDesc}
                        onChange={(e) => setChargeDesc(e.target.value)}
                        placeholder="Charge description..."
                        className="flex-1 min-w-[140px]"
                      />
                      <Input
                        type="number"
                        value={chargeAmount}
                        onChange={(e) => setChargeAmount(e.target.value)}
                        placeholder="₹ Amount"
                        className="w-28"
                      />
                      <Button type="submit" size="sm" variant="outline" disabled={addingCharge}>
                        <Plus className="size-3.5" /> Add
                      </Button>
                    </form>

                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border">
                      <div>
                        <label className="text-xs font-semibold">Discount (₹)</label>
                        <Input
                          type="number"
                          min={0}
                          value={checkoutDiscount}
                          onChange={(e) => setCheckoutDiscount(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold">Settlement Mode</label>
                        <select
                          value={checkoutMode}
                          onChange={(e) => setCheckoutMode(e.target.value)}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        >
                          <option value="cash">Cash</option>
                          <option value="upi">UPI</option>
                          <option value="card">Card</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                {lastWhatsappInvoice && (
                  <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-3 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                      Check-Out Complete! Send final GST invoice to guest on WhatsApp:
                    </span>
                    <a
                      href={`https://wa.me/${lastWhatsappInvoice.phone.length === 10 ? `91${lastWhatsappInvoice.phone}` : lastWhatsappInvoice.phone}?text=${encodeURIComponent(lastWhatsappInvoice.text)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="size-3.5" /> Send WhatsApp Bill
                    </a>
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setActiveFolio(null)}>
                  Close
                </Button>
                {activeFolio.stay.status === 'checked_in' && (
                  <Button type="button" disabled={checkingOut} onClick={() => void handleCheckOut()}>
                    {checkingOut ? 'Checking Out...' : 'Settle & Complete Check-Out'}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
