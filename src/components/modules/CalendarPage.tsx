import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Briefcase,
  Calendar as CalendarIcon,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FolderKanban,
  List,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  EVENT_STATUSES,
  EVENT_TYPES,
  type CalendarEvent,
  type EventStatus,
  type EventType,
} from '../../types/index.ts';
import {
  exportEventsToICS,
  exportToCSV,
  formatDate,
  isSafeUrl,
} from '../../utils/formatters.ts';
import { calendarEventSchema, extractZodErrors } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type CalendarView = 'month' | 'week' | 'agenda';
type SourceFilter = 'ALL' | EventType | 'PROJECT_DUE' | 'CONTRACT_END';

interface CalendarDisplayItem {
  id: string;
  source: 'event' | 'project' | 'contract';
  title: string;
  typeLabel: string;
  status: string;
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  allDay: boolean;
  location: string;
  description: string;
  clientId: string | null;
  employeeId: string | null;
  projectId: string | null;
  rawEvent?: CalendarEvent;
}

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay(); // 0 = Sun, 1 = Mon
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function getMonthGridDays(anchor: Date): { date: Date; iso: string; inMonth: boolean }[] {
  const firstOfMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = getMondayOfWeek(firstOfMonth);
  const days: { date: Date; iso: string; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    days.push({
      date: cur,
      iso: toLocalIsoDate(cur),
      inMonth: cur.getMonth() === anchor.getMonth(),
    });
  }
  return days;
}

function getWeekDays(anchor: Date): { date: Date; iso: string }[] {
  const monday = getMondayOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    return { date: cur, iso: toLocalIsoDate(cur) };
  });
}

function getItemToneClasses(item: CalendarDisplayItem): string {
  if (item.source === 'project') {
    return 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30';
  }
  if (item.source === 'contract') {
    return 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30';
  }
  if (item.status === 'Annulé') {
    return 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25 line-through opacity-75';
  }
  switch (item.typeLabel) {
    case 'Rendez-vous':
      return 'bg-[#D4AF37]/18 text-[#7C620F] dark:text-[#F0D372] border-[#D4AF37]/45';
    case 'Réunion':
      return 'bg-[#111827] text-white dark:bg-[#1E293B] dark:text-[#F8FAFC] border-[#111827] dark:border-[#334155]';
    case 'Échéance':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40';
    default:
      return 'bg-[#F3F4F6] text-[#111827] border-[#E5E7EB]';
  }
}

type EventFormState = {
  title: string;
  type: EventType;
  status: EventStatus;
  date: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  location: string;
  clientId: string;
  employeeId: string;
  projectId: string;
  description: string;
};

function makeEmptyForm(dateIso: string): EventFormState {
  return {
    title: '',
    type: 'Rendez-vous',
    status: 'Planifié',
    date: dateIso,
    startTime: '10:00',
    endTime: '11:00',
    allDay: false,
    location: '',
    clientId: '',
    employeeId: '',
    projectId: '',
    description: '',
  };
}

export const CalendarPage: React.FC = () => {
  const {
    db,
    can,
    addEvent,
    updateEvent,
    deleteEvent,
    setActiveRoute,
    setSelectedClientIdFromSearch,
    setSelectedEmployeeIdFromSearch,
    selectedEventIdFromSearch,
    setSelectedEventIdFromSearch,
    logActivity,
    pushToast,
  } = useAppData();

  const todayIso = useMemo(() => toLocalIsoDate(new Date()), []);
  const [view, setView] = useState<CalendarView>('month');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<SourceFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showSyncedDeadlines, setShowSyncedDeadlines] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [form, setForm] = useState<EventFormState>(() => makeEmptyForm(todayIso));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [viewingItem, setViewingItem] = useState<CalendarDisplayItem | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<CalendarEvent | null>(null);
  const [draggedEventId, setDraggedEventId] = useState<string | null>(null);
  const [dragOverIso, setDragOverIso] = useState<string | null>(null);

  // Merge manual events + optional synced project/contract deadlines
  const allItems = useMemo<CalendarDisplayItem[]>(() => {
    const manual: CalendarDisplayItem[] = db.events.map((ev) => ({
      id: ev.id,
      source: 'event',
      title: ev.title,
      typeLabel: ev.type,
      status: ev.status,
      date: ev.date,
      startTime: ev.startTime,
      endTime: ev.endTime,
      allDay: ev.allDay,
      location: ev.location,
      description: ev.description,
      clientId: ev.clientId,
      employeeId: ev.employeeId,
      projectId: ev.projectId,
      rawEvent: ev,
    }));

    if (!showSyncedDeadlines) return manual;

    const projectDue: CalendarDisplayItem[] = db.projects
      .filter((p) => Boolean(p.dueDate))
      .map((p) => ({
        id: `sync_prj_${p.id}`,
        source: 'project',
        title: p.title,
        typeLabel: 'Échéance projet',
        status: p.status,
        date: p.dueDate,
        startTime: '',
        endTime: '',
        allDay: true,
        location: '',
        description: p.description || `Échéance du projet ${p.projectCode}.`,
        clientId: p.clientId,
        employeeId: p.assignedEmployeeId,
        projectId: p.id,
      }));

    const contractEnd: CalendarDisplayItem[] = db.clients
      .filter((c) => Boolean(c.contractEndDate))
      .map((c) => ({
        id: `sync_ctr_${c.id}`,
        source: 'contract',
        title: `Fin contrat · ${c.companyName}`,
        typeLabel: 'Fin de contrat',
        status: c.status,
        date: c.contractEndDate,
        startTime: '',
        endTime: '',
        allDay: true,
        location: c.city,
        description: `Échéance contractuelle de ${c.companyName} (${c.firstName} ${c.lastName}).`,
        clientId: c.id,
        employeeId: null,
        projectId: null,
      }));

    return [...manual, ...projectDue, ...contractEnd];
  }, [db.events, db.projects, db.clients, showSyncedDeadlines]);

  // Open event when navigated from global search
  useEffect(() => {
    if (selectedEventIdFromSearch) {
      const target = allItems.find((it) => it.id === selectedEventIdFromSearch);
      if (target) {
        setViewingItem(target);
        setSelectedDayIso(target.date);
        const dt = new Date(`${target.date}T12:00:00`);
        if (!Number.isNaN(dt.getTime())) setCursorDate(dt);
      }
      setSelectedEventIdFromSearch(null);
    }
  }, [selectedEventIdFromSearch, allItems, setSelectedEventIdFromSearch]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems
      .filter((it) => {
        if (typeFilter === 'PROJECT_DUE' && it.source !== 'project') return false;
        if (typeFilter === 'CONTRACT_END' && it.source !== 'contract') return false;
        if (
          typeFilter !== 'ALL' &&
          typeFilter !== 'PROJECT_DUE' &&
          typeFilter !== 'CONTRACT_END' &&
          (it.source !== 'event' || it.typeLabel !== typeFilter)
        ) {
          return false;
        }
        if (statusFilter !== 'ALL' && it.status !== statusFilter) return false;
        if (q) {
          const client = db.clients.find((c) => c.id === it.clientId);
          const emp = db.employees.find((e) => e.id === it.employeeId);
          const hay = `${it.title} ${it.typeLabel} ${it.location} ${it.description} ${client?.companyName || ''} ${emp ? `${emp.firstName} ${emp.lastName}` : ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.allDay && !b.allDay) return -1;
        if (!a.allDay && b.allDay) return 1;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
  }, [allItems, search, typeFilter, statusFilter, db.clients, db.employees]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarDisplayItem[]>();
    for (const item of filteredItems) {
      const existing = map.get(item.date);
      if (existing) existing.push(item);
      else map.set(item.date, [item]);
    }
    return map;
  }, [filteredItems]);

  const monthDays = useMemo(() => getMonthGridDays(cursorDate), [cursorDate]);
  const weekDays = useMemo(() => getWeekDays(cursorDate), [cursorDate]);

  // Quick KPI metrics
  const kpis = useMemo(() => {
    const weekSet = new Set(getWeekDays(new Date()).map((d) => d.iso));
    const todayCount = allItems.filter((i) => i.date === todayIso && i.status !== 'Annulé').length;
    const thisWeekCount = allItems.filter(
      (i) => weekSet.has(i.date) && i.status !== 'Annulé',
    ).length;
    const meetingsCount = db.events.filter(
      (e) => (e.type === 'Rendez-vous' || e.type === 'Réunion') && e.status !== 'Annulé',
    ).length;
    const deadlinesCount = allItems.filter(
      (i) =>
        (i.typeLabel === 'Échéance' || i.source === 'project' || i.source === 'contract') &&
        i.status !== 'Annulé' &&
        i.status !== 'Terminé',
    ).length;
    return { todayCount, thisWeekCount, meetingsCount, deadlinesCount };
  }, [allItems, db.events, todayIso]);

  const selectedDayItems = itemsByDate.get(selectedDayIso) || [];
  const upcomingItems = useMemo(
    () =>
      filteredItems
        .filter((i) => i.date >= todayIso && i.status !== 'Annulé' && i.status !== 'Terminé')
        .slice(0, 6),
    [filteredItems, todayIso],
  );

  // Navigation helpers
  const periodTitle = useMemo(() => {
    if (view === 'week') {
      const start = weekDays[0].date;
      const end = weekDays[6].date;
      const sFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(start);
      const eFmt = new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(end);
      return `${sFmt} — ${eFmt}`;
    }
    const label = new Intl.DateTimeFormat('fr-FR', {
      month: 'long',
      year: 'numeric',
    }).format(cursorDate);
    return label.charAt(0).toUpperCase() + label.slice(1);
  }, [view, cursorDate, weekDays]);

  const goPrev = () => {
    const next = new Date(cursorDate);
    if (view === 'week') next.setDate(next.getDate() - 7);
    else next.setMonth(next.getMonth() - 1);
    setCursorDate(next);
  };

  const goNext = () => {
    const next = new Date(cursorDate);
    if (view === 'week') next.setDate(next.getDate() + 7);
    else next.setMonth(next.getMonth() + 1);
    setCursorDate(next);
  };

  const goToday = () => {
    const now = new Date();
    setCursorDate(now);
    setSelectedDayIso(toLocalIsoDate(now));
  };

  // CRUD Modal helpers
  const openCreateModal = (dateIso?: string, defaultType: EventType = 'Rendez-vous') => {
    setEditingEventId(null);
    setForm({
      ...makeEmptyForm(dateIso || selectedDayIso || todayIso),
      type: defaultType,
      allDay: defaultType === 'Échéance',
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setEditingEventId(ev.id);
    setForm({
      title: ev.title,
      type: ev.type,
      status: ev.status,
      date: ev.date,
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '10:00',
      allDay: ev.allDay,
      location: ev.location || '',
      clientId: ev.clientId || '',
      employeeId: ev.employeeId || '',
      projectId: ev.projectId || '',
      description: ev.description || '',
    });
    setErrors({});
    setViewingItem(null);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = calendarEventSchema.safeParse({
      title: form.title,
      type: form.type,
      status: form.status,
      date: form.date,
      startTime: form.allDay ? '00:00' : form.startTime,
      endTime: form.allDay ? '23:59' : form.endTime,
      allDay: form.allDay,
      location: form.location,
      clientId: form.clientId || null,
      employeeId: form.employeeId || null,
      projectId: form.projectId || null,
      description: form.description,
    });

    if (!parsed.success) {
      setErrors(extractZodErrors(parsed.error));
      pushToast('error', 'Veuillez corriger les champs signalés.');
      return;
    }

    const res = editingEventId
      ? updateEvent(editingEventId, parsed.data)
      : addEvent(parsed.data);

    if (!res.ok) {
      pushToast('error', res.error || 'Action impossible.');
      return;
    }

    setSelectedDayIso(parsed.data.date);
    setFormOpen(false);
    setEditingEventId(null);
  };

  const handleDropOnDate = (targetIso: string) => {
    setDragOverIso(null);
    if (!draggedEventId || !can('manage_events')) {
      setDraggedEventId(null);
      return;
    }
    const target = db.events.find((e) => e.id === draggedEventId);
    setDraggedEventId(null);
    if (!target || target.date === targetIso) return;
    updateEvent(target.id, { date: targetIso });
    setSelectedDayIso(targetIso);
  };

  const handleExportICS = () => {
    const manualToExport = filteredItems
      .filter((i) => i.source === 'event' || i.source === 'project' || i.source === 'contract')
      .map((i) => ({
        id: i.id,
        title: `${i.typeLabel} · ${i.title}`,
        date: i.date,
        startTime: i.startTime || '09:00',
        endTime: i.endTime || '10:00',
        allDay: i.allDay,
        location: i.location,
        description: i.description,
      }));
    if (manualToExport.length === 0) {
      pushToast('info', 'Aucun événement à exporter.');
      return;
    }
    exportEventsToICS('expert-digital-calendrier.ics', manualToExport, db.settings.companyName);
    logActivity('EXPORT', 'Événement', 'Export ICS', `${manualToExport.length} événement(s) exporté(s).`);
    pushToast('success', 'Calendrier exporté au format .ics.');
  };

  const handleExportCSV = () => {
    const headers = ['Titre', 'Type', 'Date', 'Début', 'Fin', 'Journée entière', 'Statut', 'Lieu', 'Client', 'Collaborateur'];
    const rows = filteredItems.map((i) => {
      const client = db.clients.find((c) => c.id === i.clientId);
      const emp = db.employees.find((e) => e.id === i.employeeId);
      return [
        i.title,
        i.typeLabel,
        i.date,
        i.allDay ? '—' : i.startTime,
        i.allDay ? '—' : i.endTime,
        i.allDay ? 'Oui' : 'Non',
        i.status,
        i.location,
        client?.companyName || '',
        emp ? `${emp.firstName} ${emp.lastName}` : '',
      ];
    });
    exportToCSV('expert-digital-calendrier.csv', headers, rows);
    logActivity('EXPORT', 'Événement', 'Export CSV', `${filteredItems.length} événement(s) exporté(s).`);
    pushToast('success', 'Export CSV du calendrier téléchargé.');
  };

  const agendaGroups = useMemo(() => {
    const groups: { iso: string; items: CalendarDisplayItem[] }[] = [];
    const seen = new Map<string, CalendarDisplayItem[]>();
    for (const item of filteredItems) {
      const list = seen.get(item.date);
      if (list) list.push(item);
      else {
        const fresh = [item];
        seen.set(item.date, fresh);
        groups.push({ iso: item.date, items: fresh });
      }
    }
    return groups;
  }, [filteredItems]);

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] outline-none transition-colors';
  const labelClass = 'block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Calendrier
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Planification des rendez-vous, réunions d’équipe et échéances projets / contrats
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportICS}
            disabled={filteredItems.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export .ics
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredItems.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          {can('manage_events') && (
            <button
              type="button"
              onClick={() => openCreateModal(selectedDayIso)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Nouvel événement
            </button>
          )}
        </div>
      </div>

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Aujourd’hui', value: kpis.todayCount, icon: CalendarDays, sub: 'événement(s) actif(s)' },
          { label: 'Cette semaine', value: kpis.thisWeekCount, icon: Clock, sub: 'lundi à dimanche' },
          { label: 'Rendez-vous & Réunions', value: kpis.meetingsCount, icon: Users, sub: 'enregistrés' },
          { label: 'Échéances à venir', value: kpis.deadlinesCount, icon: CalendarClock, sub: 'manuelles & synchronisées' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8] truncate">
                  {card.label}
                </p>
                <Icon className="h-4 w-4 text-[#D4AF37] shrink-0" />
              </div>
              <p className="mt-2 text-2xl font-mono font-bold text-[#111827] dark:text-white tabular-nums">
                {card.value}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#94A3B8]">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Main Toolbar */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Period navigation */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Période précédente"
                className="p-2 hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] text-[#374151] dark:text-[#E5E7EB] transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={goToday}
                className="px-3 py-1.5 text-xs font-semibold text-[#111827] dark:text-white border-x border-[#E5E7EB] dark:border-[#243044] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors whitespace-nowrap"
              >
                Aujourd’hui
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Période suivante"
                className="p-2 hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] text-[#374151] dark:text-[#E5E7EB] transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h2 className="text-base font-semibold text-[#111827] dark:text-white ml-2">
              {view === 'agenda' ? 'Agenda chronologique' : periodTitle}
            </h2>
          </div>

          {/* View Switch */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F3F4F6] dark:bg-[#1A2232] w-fit">
            {(
              [
                { id: 'month', label: 'Mois', icon: CalendarIcon },
                { id: 'week', label: 'Semaine', icon: CalendarDays },
                { id: 'agenda', label: 'Agenda', icon: List },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setView(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    view === opt.id
                      ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                      : 'text-[#4B5563] dark:text-[#CBD5E1] hover:text-[#111827] dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-[#F3F4F6] dark:border-[#1F2937]">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un événement, client..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as SourceFilter)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none"
            >
              <option value="ALL">Tous les types</option>
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              <option value="PROJECT_DUE">Échéances projets</option>
              <option value="CONTRACT_END">Fins de contrats</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none"
            >
              <option value="ALL">Tous les statuts</option>
              {EVENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#4B5563] dark:text-[#CBD5E1] cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={showSyncedDeadlines}
              onChange={(e) => setShowSyncedDeadlines(e.target.checked)}
              className="rounded border-[#D1D5DB] text-[#D4AF37] focus:ring-[#D4AF37]"
            />
            Inclure échéances projets & contrats
          </label>
        </div>
      </div>

      {/* Main Content Grid: Calendar + Side Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-5 items-start">
        <div className="xl:col-span-3 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
          {/* MONTH VIEW */}
          {view === 'month' && (
            <div className="overflow-x-auto">
              <div className="min-w-[700px]">
                <div className="grid grid-cols-7 border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60">
                  {WEEKDAY_LABELS.map((day) => (
                    <div
                      key={day}
                      className="py-2.5 px-3 text-center text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]"
                    >
                      {day}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 divide-x divide-y divide-[#F3F4F6] dark:divide-[#1F2937]">
                  {monthDays.map(({ date, iso, inMonth }) => {
                    const dayItems = itemsByDate.get(iso) || [];
                    const isToday = iso === todayIso;
                    const isSelected = iso === selectedDayIso;
                    const isDragTarget = dragOverIso === iso;

                    return (
                      <div
                        key={iso}
                        onClick={() => setSelectedDayIso(iso)}
                        onDragOver={(e) => {
                          if (!draggedEventId) return;
                          e.preventDefault();
                          setDragOverIso(iso);
                        }}
                        onDragLeave={() => {
                          if (dragOverIso === iso) setDragOverIso(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleDropOnDate(iso);
                        }}
                        className={`group relative min-h-[112px] p-2 transition-colors cursor-pointer ${
                          inMonth
                            ? 'bg-white dark:bg-[#111827]'
                            : 'bg-[#F9FAFB]/70 dark:bg-[#0E1420]'
                        } ${
                          isDragTarget
                            ? 'ring-2 ring-inset ring-[#D4AF37] bg-[#D4AF37]/10'
                            : isSelected
                              ? 'bg-[#D4AF37]/[0.05]'
                              : 'hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/40'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-mono tabular-nums ${
                              isToday
                                ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-bold'
                                : inMonth
                                  ? 'text-[#111827] dark:text-[#E5E7EB] font-medium'
                                  : 'text-[#9CA3AF] dark:text-[#475569]'
                            }`}
                          >
                            {date.getDate()}
                          </span>

                          {can('manage_events') && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCreateModal(iso);
                              }}
                              aria-label={`Ajouter un événement le ${iso}`}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-[#6B7280] hover:text-[#111827] hover:bg-[#E5E7EB]/60 dark:hover:text-white dark:hover:bg-white/10 transition-all"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="space-y-1">
                          {dayItems.slice(0, 3).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              draggable={item.source === 'event' && can('manage_events')}
                              onDragStart={(e) => {
                                if (item.source !== 'event') return;
                                e.stopPropagation();
                                setDraggedEventId(item.id);
                              }}
                              onDragEnd={() => {
                                setDraggedEventId(null);
                                setDragOverIso(null);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDayIso(iso);
                                setViewingItem(item);
                              }}
                              className={`w-full text-left px-1.5 py-1 rounded border text-[11px] leading-tight truncate transition-opacity hover:opacity-90 ${getItemToneClasses(item)}`}
                              title={`${item.allDay ? 'Journée' : item.startTime} · ${item.title}`}
                            >
                              {!item.allDay && item.startTime && (
                                <span className="font-mono mr-1 opacity-80">{item.startTime}</span>
                              )}
                              <span className="font-medium">{item.title}</span>
                            </button>
                          ))}
                          {dayItems.length > 3 && (
                            <p className="px-1 text-[10.5px] font-medium text-[#6B7280] dark:text-[#94A3B8]">
                              + {dayItems.length - 3} autre(s)
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* WEEK VIEW */}
          {view === 'week' && (
            <div className="overflow-x-auto">
              <div className="min-w-[780px] grid grid-cols-7 divide-x divide-[#E5E7EB] dark:divide-[#243044]">
                {weekDays.map(({ date, iso }) => {
                  const dayItems = itemsByDate.get(iso) || [];
                  const isToday = iso === todayIso;
                  const isSelected = iso === selectedDayIso;
                  const dayName = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(date);
                  const isDragTarget = dragOverIso === iso;

                  return (
                    <div
                      key={iso}
                      onClick={() => setSelectedDayIso(iso)}
                      onDragOver={(e) => {
                        if (!draggedEventId) return;
                        e.preventDefault();
                        setDragOverIso(iso);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDropOnDate(iso);
                      }}
                      className={`min-h-[420px] flex flex-col cursor-pointer transition-colors ${
                        isDragTarget
                          ? 'bg-[#D4AF37]/10'
                          : isSelected
                            ? 'bg-[#D4AF37]/[0.04]'
                            : ''
                      }`}
                    >
                      <div className="p-3 border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 flex items-center justify-between">
                        <div>
                          <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#94A3B8] capitalize">
                            {dayName}
                          </p>
                          <p
                            className={`mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-sm font-mono font-semibold tabular-nums ${
                              isToday
                                ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
                                : 'text-[#111827] dark:text-white'
                            }`}
                          >
                            {date.getDate()}
                          </p>
                        </div>
                        {can('manage_events') && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openCreateModal(iso);
                            }}
                            aria-label={`Ajouter le ${iso}`}
                            className="p-1.5 rounded-md text-[#6B7280] hover:bg-[#E5E7EB]/60 dark:hover:bg-white/10"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex-1 p-2 space-y-2">
                        {dayItems.length === 0 ? (
                          <p className="text-[11px] text-[#9CA3AF] dark:text-[#475569] text-center pt-6">
                            Libre
                          </p>
                        ) : (
                          dayItems.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              draggable={item.source === 'event' && can('manage_events')}
                              onDragStart={() => {
                                if (item.source === 'event') setDraggedEventId(item.id);
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewingItem(item);
                              }}
                              className={`w-full text-left p-2 rounded-lg border text-xs space-y-1 transition-opacity hover:opacity-90 ${getItemToneClasses(item)}`}
                            >
                              <p className="font-mono text-[10.5px] opacity-80">
                                {item.allDay
                                  ? 'Journée entière'
                                  : `${item.startTime}${item.endTime ? `–${item.endTime}` : ''}`}
                              </p>
                              <p className="font-semibold leading-snug">{item.title}</p>
                              <p className="text-[10.5px] opacity-80">{item.typeLabel}</p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* AGENDA VIEW */}
          {view === 'agenda' && (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#243044]">
              {agendaGroups.length === 0 ? (
                <div className="py-16 px-6 text-center">
                  <CalendarIcon className="h-8 w-8 mx-auto text-[#9CA3AF] mb-2" />
                  <p className="text-sm font-medium text-[#111827] dark:text-white">
                    Aucun événement planifié
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                    Ajoutez votre premier rendez-vous, réunion ou échéance pour démarrer votre agenda.
                  </p>
                  {can('manage_events') && (
                    <button
                      type="button"
                      onClick={() => openCreateModal(todayIso)}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] text-[#111827] text-xs font-semibold"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Planifier un événement
                    </button>
                  )}
                </div>
              ) : (
                agendaGroups.map((group) => (
                  <div key={group.iso} className="p-5">
                    <div className="flex items-center gap-2 mb-3">
                      <h3 className="text-sm font-semibold text-[#111827] dark:text-white tabular-nums">
                        {formatDate(group.iso, db.settings.timezone)}
                      </h3>
                      {group.iso === todayIso && (
                        <span className="text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                          · Aujourd’hui
                        </span>
                      )}
                    </div>
                    <div className="space-y-2.5">
                      {group.items.map((item) => {
                        const client = db.clients.find((c) => c.id === item.clientId);
                        const emp = db.employees.find((e) => e.id === item.employeeId);
                        return (
                          <div
                            key={item.id}
                            onClick={() => setViewingItem(item)}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] hover:border-[#D4AF37]/60 cursor-pointer transition-colors"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                                <span className="font-mono font-semibold text-[#111827] dark:text-white tabular-nums">
                                  {item.allDay
                                    ? 'Journée'
                                    : `${item.startTime}–${item.endTime || item.startTime}`}
                                </span>
                                <span>·</span>
                                <span className="font-medium text-[#9A7B16] dark:text-[#D4AF37]">
                                  {item.typeLabel}
                                </span>
                                {client && (
                                  <>
                                    <span>·</span>
                                    <span>{client.companyName}</span>
                                  </>
                                )}
                                {emp && (
                                  <>
                                    <span>·</span>
                                    <span>
                                      {emp.firstName} {emp.lastName}
                                    </span>
                                  </>
                                )}
                              </div>
                              <p className="text-sm font-semibold text-[#111827] dark:text-white">
                                {item.title}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <StatusLabel status={item.status} />
                              {item.rawEvent && can('manage_events') && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditModal(item.rawEvent!);
                                  }}
                                  className="p-1.5 rounded-md text-[#6B7280] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                                  title="Modifier"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Subtle legend footer */}
          <div className="px-4 py-3 border-t border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/40 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#D4AF37]" /> Rendez-vous
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#111827] dark:bg-[#334155]" /> Réunion
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Échéance
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Projet
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" /> Contrat
              </span>
            </div>
            {view !== 'agenda' && can('manage_events') && (
              <span>Glissez un événement vers un autre jour pour le reprogrammer</span>
            )}
          </div>
        </div>

        {/* Right Side Panel: Selected Day & Upcoming */}
        <div className="space-y-5">
          {/* Selected day details */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E5E7EB] dark:border-[#243044]">
              <div>
                <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#94A3B8]">
                  Journée sélectionnée
                </p>
                <h3 className="text-sm font-semibold text-[#111827] dark:text-white mt-0.5 tabular-nums">
                  {formatDate(selectedDayIso, db.settings.timezone)}
                </h3>
              </div>
              {can('manage_events') && (
                <button
                  type="button"
                  onClick={() => openCreateModal(selectedDayIso)}
                  className="p-1.5 rounded-lg bg-[#D4AF37]/15 text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/25 transition-colors"
                  title="Ajouter à cette date"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              {selectedDayItems.length === 0 ? (
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] py-4 text-center">
                  Aucun événement prévu ce jour.
                </p>
              ) : (
                selectedDayItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setViewingItem(item)}
                    className="w-full text-left p-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] hover:bg-[#F3F4F6] dark:hover:bg-[#222C3E] transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                        {item.allDay ? 'Journée' : `${item.startTime}–${item.endTime}`}
                      </span>
                      <span className="font-medium text-[#9A7B16] dark:text-[#D4AF37]">
                        {item.typeLabel}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#111827] dark:text-white leading-snug">
                      {item.title}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Upcoming list */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
            <h3 className="text-sm font-semibold text-[#111827] dark:text-white pb-3 border-b border-[#E5E7EB] dark:border-[#243044]">
              Prochaines échéances
            </h3>
            <div className="mt-3 space-y-3">
              {upcomingItems.length === 0 ? (
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] py-3 text-center">
                  Rien de planifié à venir.
                </p>
              ) : (
                upcomingItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedDayIso(item.date);
                      setViewingItem(item);
                    }}
                    className="w-full text-left flex items-start justify-between gap-3 group"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#111827] dark:text-white group-hover:text-[#9A7B16] dark:group-hover:text-[#D4AF37] transition-colors truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                        {formatDate(item.date, db.settings.timezone)} · {item.typeLabel}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Create / Edit Event Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingEventId ? 'Modifier l’événement' : 'Nouvel événement'}
        subtitle="Planifiez un rendez-vous client, une réunion interne ou une échéance."
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className={labelClass}>Titre *</label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex. Réunion de lancement campagne SEA"
                className={inputClass}
              />
              {errors.title && <p className="mt-1 text-xs text-red-600">{errors.title}</p>}
            </div>

            <div>
              <label className={labelClass}>Type d’événement</label>
              <select
                value={form.type}
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as EventType }))}
                className={inputClass}
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Statut</label>
              <select
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as EventStatus }))}
                className={inputClass}
              >
                {EVENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Date *</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                className={inputClass}
              />
              {errors.date && <p className="mt-1 text-xs text-red-600">{errors.date}</p>}
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm text-[#374151] dark:text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allDay}
                  onChange={(e) => setForm((f) => ({ ...f, allDay: e.target.checked }))}
                  className="rounded border-[#D1D5DB] text-[#D4AF37]"
                />
                Journée entière
              </label>
            </div>

            {!form.allDay && (
              <>
                <div>
                  <label className={labelClass}>Heure de début</label>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Heure de fin</label>
                  <input
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
                    className={`${inputClass} font-mono`}
                  />
                  {errors.endTime && <p className="mt-1 text-xs text-red-600">{errors.endTime}</p>}
                </div>
              </>
            )}

            <div className="md:col-span-2">
              <label className={labelClass}>Lieu ou lien de visioconférence</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                placeholder="Ex. Bureau Casablanca ou https://meet.google.com/..."
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Client associé</label>
              <select
                value={form.clientId}
                onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Aucun —</option>
                {db.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Collaborateur responsable</label>
              <select
                value={form.employeeId}
                onChange={(e) => setForm((f) => ({ ...f, employeeId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Aucun —</option>
                {db.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className={labelClass}>Projet lié</label>
              <select
                value={form.projectId}
                onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Aucun —</option>
                {db.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} · {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className={labelClass}>Notes / ordre du jour</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
                placeholder="Points à aborder, livrables attendus..."
              />
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-sm font-medium text-[#374151] dark:text-[#E5E7EB]"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-sm font-semibold"
            >
              {editingEventId ? 'Mettre à jour' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        title={viewingItem?.title || 'Détails'}
        subtitle={
          viewingItem
            ? `${viewingItem.typeLabel} · ${formatDate(viewingItem.date, db.settings.timezone)}`
            : undefined
        }
        size="md"
      >
        {viewingItem && (() => {
          const client = db.clients.find((c) => c.id === viewingItem.clientId);
          const emp = db.employees.find((e) => e.id === viewingItem.employeeId);
          const prj = db.projects.find((p) => p.id === viewingItem.projectId);
          const hasLink =
            viewingItem.location &&
            /^https?:\/\//i.test(viewingItem.location) &&
            isSafeUrl(viewingItem.location);

          return (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <StatusLabel status={viewingItem.status} />
                <span className="text-xs font-mono text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                  {viewingItem.allDay
                    ? 'Journée entière'
                    : `${viewingItem.startTime} — ${viewingItem.endTime || viewingItem.startTime}`}
                </span>
              </div>

              {viewingItem.location && (
                <div className="flex items-start gap-2.5 text-sm text-[#374151] dark:text-[#CBD5E1]">
                  <MapPin className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
                  {hasLink ? (
                    <a
                      href={viewingItem.location}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#9A7B16] dark:text-[#D4AF37] hover:underline break-all"
                    >
                      {viewingItem.location}
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    </a>
                  ) : (
                    <span>{viewingItem.location}</span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#E5E7EB] dark:border-[#243044] text-sm">
                {client && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClientIdFromSearch(client.id);
                      setActiveRoute('clients');
                      setViewingItem(null);
                    }}
                    className="flex items-center gap-2 text-left p-2.5 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] hover:bg-[#F3F4F6] dark:hover:bg-[#222C3E]"
                  >
                    <Briefcase className="h-4 w-4 text-[#D4AF37] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">Client</p>
                      <p className="text-xs font-semibold text-[#111827] dark:text-white truncate">
                        {client.companyName}
                      </p>
                    </div>
                  </button>
                )}

                {emp && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEmployeeIdFromSearch(emp.id);
                      setActiveRoute('employees');
                      setViewingItem(null);
                    }}
                    className="flex items-center gap-2 text-left p-2.5 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] hover:bg-[#F3F4F6] dark:hover:bg-[#222C3E]"
                  >
                    <User className="h-4 w-4 text-[#D4AF37] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">Responsable</p>
                      <p className="text-xs font-semibold text-[#111827] dark:text-white truncate">
                        {emp.firstName} {emp.lastName}
                      </p>
                    </div>
                  </button>
                )}

                {prj && (
                  <div className="sm:col-span-2 flex items-center gap-2 p-2.5 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232]">
                    <FolderKanban className="h-4 w-4 text-[#D4AF37] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">Projet lié</p>
                      <p className="text-xs font-semibold text-[#111827] dark:text-white truncate">
                        {prj.projectCode} · {prj.title}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {viewingItem.description && (
                <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#243044]">
                  <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mb-1">Description</p>
                  <p className="text-sm text-[#374151] dark:text-[#CBD5E1] leading-relaxed">
                    {viewingItem.description}
                  </p>
                </div>
              )}

              {viewingItem.source !== 'event' && (
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] pt-2">
                  Élément synchronisé automatiquement depuis le module{' '}
                  {viewingItem.source === 'project' ? 'Projets' : 'Clients'}. Modifiez la date directement sur la fiche associée.
                </p>
              )}

              {viewingItem.rawEvent && (
                <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#243044] flex flex-wrap items-center justify-between gap-2">
                  {can('manage_events') && (
                    <select
                      value={viewingItem.rawEvent.status}
                      onChange={(e) => {
                        const newStatus = e.target.value as EventStatus;
                        const res = updateEvent(viewingItem.rawEvent!.id, { status: newStatus });
                        if (res.ok && res.data) {
                          setViewingItem({
                            ...viewingItem,
                            status: newStatus,
                            rawEvent: res.data,
                          });
                        }
                      }}
                      className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium"
                    >
                      {EVENT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center gap-2 ml-auto">
                    {can('delete_events') && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeletingEvent(viewingItem.rawEvent!);
                          setViewingItem(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Supprimer
                      </button>
                    )}
                    {can('manage_events') && (
                      <button
                        type="button"
                        onClick={() => openEditModal(viewingItem.rawEvent!)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Modifier
                      </button>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          );
        })()}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingEvent)}
        onClose={() => setDeletingEvent(null)}
        onConfirm={() => {
          if (deletingEvent) deleteEvent(deletingEvent.id);
        }}
        title="Supprimer cet événement ?"
        description={
          deletingEvent
            ? `Voulez-vous vraiment retirer « ${deletingEvent.title} » du calendrier ?`
            : ''
        }
      />
    </div>
  );
};
