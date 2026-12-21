import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';

function formatDuration(mins) {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function format12Hour(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

function expandLeaveDates(startStr, endStr) {
  const dates = [];
  if (!startStr || !endStr) return dates;
  const cleanStart = String(startStr).slice(0, 10);
  const cleanEnd = String(endStr).slice(0, 10);
  const [sy, sm, sd] = cleanStart.split('-').map(Number);
  const [ey, em, ed] = cleanEnd.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return dates;
  const cur = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  while (cur <= end && dates.length < 90) {
    const y = cur.getUTCFullYear();
    const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cur.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function AttendanceCalendar({
  records = [],
  approvedLeaves = [],
  birthdays = [],
  holidays = [],
  month,
  onMonthChange,
}) {
  const [selectedDate, setSelectedDate] = useState(null);

  const [yearNum, monthNum] = useMemo(() => {
    const [y, m] = String(month || new Date().toISOString().slice(0, 7))
      .split('-')
      .map(Number);
    return [y, m];
  }, [month]);

  const recordMap = useMemo(() => {
    const map = new Map();
    for (const r of records) {
      map.set(r.date, r);
    }
    return map;
  }, [records]);

  const leaveMap = useMemo(() => {
    const map = new Map();
    for (const l of approvedLeaves) {
      for (const d of expandLeaveDates(l.start_date, l.end_date)) {
        map.set(d, l);
      }
    }
    return map;
  }, [approvedLeaves]);

  const birthdayMap = useMemo(() => {
    const map = new Map();
    for (const b of birthdays) {
      if (!b.date_of_birth) continue;
      const mmdd = String(b.date_of_birth).slice(5, 10);
      if (!mmdd) continue;
      const list = map.get(mmdd) || [];
      list.push(b);
      map.set(mmdd, list);
    }
    return map;
  }, [birthdays]);

  const holidayMap = useMemo(() => {
    const map = new Map();
    for (const h of holidays) {
      if (h?.date && h.status !== 'inactive') {
        map.set(String(h.date).slice(0, 10), h);
      }
    }
    return map;
  }, [holidays]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(yearNum, monthNum - 1, 1);
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const startOffset = firstDay.getDay();

    const cells = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({
        day: d,
        date: iso,
        record: recordMap.get(iso) || null,
        leave: leaveMap.get(iso) || null,
        birthdays: birthdayMap.get(iso.slice(5, 10)) || [],
        holiday: holidayMap.get(iso) || null,
      });
    }
    return cells;
  }, [yearNum, monthNum, recordMap, leaveMap, birthdayMap, holidayMap]);

  const shiftMonth = (delta) => {
    if (!onMonthChange) return;
    const d = new Date(yearNum, monthNum - 1 + delta, 1);
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setSelectedDate(null);
    onMonthChange(next);
  };

  const monthTitle = new Date(yearNum, monthNum - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const selectedRecord = selectedDate ? recordMap.get(selectedDate) : null;
  const selectedLeave = selectedDate ? leaveMap.get(selectedDate) : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-indigo-600" />
          <h3 className="text-sm font-bold text-slate-900">Attendance &amp; Leave Calendar</h3>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              Present
            </span>
            <span className="inline-flex items-center gap-1 text-amber-700">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              Half Day
            </span>
            <span className="inline-flex items-center gap-1 text-rose-700">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              Absent
            </span>
            <span className="inline-flex items-center gap-1 text-indigo-700">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
              On Leave
            </span>
            <span className="inline-flex items-center gap-1 text-purple-700">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
              Holiday / Festival
            </span>
            <span className="inline-flex items-center gap-1 text-slate-600">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
              Week Off
            </span>
          </div>

          {onMonthChange && (
            <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-1 rounded-lg hover:bg-white text-slate-600 transition"
                title="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-bold text-slate-800 min-w-[110px] text-center">
                {monthTitle}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-1 rounded-lg hover:bg-white text-slate-600 transition"
                title="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-[11px] font-bold text-slate-400 py-1">
            {w}
          </div>
        ))}

        {calendarCells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} className="min-h-[4.25rem] sm:min-h-[4.75rem] rounded-xl bg-slate-50/40" />;
          }
          const rec = cell.record;
          const lv = cell.leave;
          const bdays = cell.birthdays || [];
          const hol = cell.holiday;
          const isSelected = selectedDate === cell.date;
          const isSpecialStatus =
            rec?.status === 'holiday' || rec?.status === 'weekoff' || rec?.status === 'leave';
          const effectiveWorked =
            !isSpecialStatus && rec?.worked_minutes != null
              ? rec.worked_minutes + Math.min(Number(rec.late_minutes || 0), 30)
              : null;
          const effectiveStatus = rec
            ? isSpecialStatus
              ? rec.status
              : rec.status === 'absent'
                ? 'absent'
                : rec.worked_minutes != null && rec.worked_minutes <= 240 && !rec.gate_pass_out
                  ? 'absent'
                  : effectiveWorked != null && rec.worked_minutes > 240 && effectiveWorked < 510
                    ? 'half_day'
                    : rec.status
            : null;
          const statusStyle = rec
            ? effectiveStatus === 'present'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:border-emerald-400'
              : effectiveStatus === 'half_day'
              ? 'bg-amber-50 border-amber-200 text-amber-900 hover:border-amber-400'
              : effectiveStatus === 'holiday'
              ? 'bg-purple-50 border-purple-200 text-purple-900 hover:border-purple-400'
              : effectiveStatus === 'weekoff'
              ? 'bg-slate-100 border-slate-300 text-slate-700 hover:border-slate-400'
              : effectiveStatus === 'leave'
              ? 'bg-indigo-50 border-indigo-200 text-indigo-900 hover:border-indigo-400'
              : 'bg-rose-50 border-rose-200 text-rose-900 hover:border-rose-400'
            : lv
            ? 'bg-indigo-50 border-indigo-200 text-indigo-900 hover:border-indigo-400'
            : hol
            ? 'bg-purple-50 border-purple-200 text-purple-900 hover:border-purple-400'
            : bdays.length > 0
            ? 'bg-pink-50/70 border-pink-200 text-pink-900 hover:border-pink-400'
            : 'bg-slate-50 border-slate-100 text-slate-500 hover:border-slate-300';

          return (
            <button
              key={cell.date}
              type="button"
              onClick={() => setSelectedDate(isSelected ? null : cell.date)}
              className={`min-h-[4.25rem] sm:min-h-[4.75rem] rounded-xl border p-1.5 flex flex-col justify-between text-left transition ${statusStyle} ${
                isSelected ? 'ring-2 ring-indigo-500' : ''
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-bold">{cell.day}</span>
                {rec?.late_minutes > 0 ? (
                  <span className="text-[9px] px-1 rounded bg-amber-200/80 text-amber-900 font-bold">
                    +{rec.late_minutes}m
                  </span>
                ) : lv ? (
                  <span
                    className={`text-[9px] px-1 rounded font-bold ${
                      lv.status === 'pending'
                        ? 'bg-amber-200/80 text-amber-900'
                        : 'bg-indigo-200/80 text-indigo-900'
                    }`}
                  >
                    {lv.status === 'pending' ? 'Req' : 'Leave'}
                  </span>
                ) : hol ? (
                  <span className="text-[9px] px-1 rounded bg-purple-200/80 text-purple-900 font-bold">
                    🎉
                  </span>
                ) : bdays.length > 0 ? (
                  <span className="text-[9px] px-1 rounded bg-pink-200/80 text-pink-900 font-bold">
                    🎂
                  </span>
                ) : null}
              </div>
              {rec ? (
                <div className="text-[9px] sm:text-[10px] font-semibold leading-tight w-full space-y-0.5">
                  {effectiveStatus === 'absent' ? (
                    <div className="truncate">Absent</div>
                  ) : effectiveStatus === 'holiday' ? (
                    <div className="truncate text-purple-700" title={rec.note || 'Holiday'}>
                      {rec.note && !rec.note.startsWith('Marked as') ? rec.note : 'Holiday'}
                    </div>
                  ) : effectiveStatus === 'weekoff' ? (
                    <div className="truncate text-slate-600" title={rec.note || 'Week Off'}>
                      Week Off
                    </div>
                  ) : effectiveStatus === 'leave' ? (
                    <div className="truncate text-indigo-700" title={rec.note || 'Leave'}>
                      Leave
                    </div>
                  ) : (
                    <>
                      {rec.entry_time && (
                        <div
                          className={`truncate ${
                            effectiveStatus === 'half_day' ? 'text-amber-900' : 'text-emerald-800'
                          }`}
                        >
                          In: {format12Hour(rec.entry_time)}
                        </div>
                      )}
                      {rec.exit_time && (
                        <div className="truncate text-slate-700">
                          Out: {format12Hour(rec.exit_time)}
                        </div>
                      )}
                      {!rec.entry_time && !rec.exit_time && (
                        <div className="truncate">
                          {effectiveStatus === 'half_day' ? 'Half Day' : 'Present'}
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : lv ? (
                <div
                  className={`text-[10px] font-semibold truncate w-full ${
                    lv.status === 'pending' ? 'text-amber-700' : 'text-indigo-700'
                  }`}
                >
                  {lv.status === 'pending' ? 'Leave Req' : 'On Leave'}
                </div>
              ) : hol ? (
                <div className="text-[10px] font-semibold truncate w-full text-purple-700" title={hol.title}>
                  {hol.title}
                </div>
              ) : bdays.length > 0 ? (
                <div className="text-[10px] font-semibold truncate w-full text-pink-700">
                  {bdays[0].name.split(' ')[0]}&apos;s Bday
                </div>
              ) : (
                <div className="text-[10px] text-slate-300">—</div>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Day Detail */}
      {selectedDate && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-bold text-slate-900">{selectedDate}</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {holidayMap.get(selectedDate) && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700">
                  🎉 {holidayMap.get(selectedDate).title} ({holidayMap.get(selectedDate).type})
                </span>
              )}
              {(birthdayMap.get(selectedDate.slice(5, 10)) || []).map((b) => (
                <span
                  key={b.id}
                  className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-pink-100 text-pink-700"
                >
                  🎂 {b.name}&apos;s Birthday
                </span>
              ))}
              {selectedLeave && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700">
                  APPROVED LEAVE
                </span>
              )}
              {selectedRecord ? (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    selectedRecord.status === 'present'
                      ? 'bg-emerald-100 text-emerald-700'
                      : selectedRecord.status === 'half_day'
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {selectedRecord.status.replace('_', ' ').toUpperCase()}
                </span>
              ) : !selectedLeave ? (
                <span className="text-slate-400">No record</span>
              ) : null}
            </div>
          </div>

          {selectedLeave && (
            <p className="text-indigo-800 bg-indigo-50/70 px-2.5 py-1.5 rounded-lg border border-indigo-100">
              <strong>Leave ({selectedLeave.start_date} → {selectedLeave.end_date}):</strong>{' '}
              {selectedLeave.reason}
              {selectedLeave.reviewed_by_name ? ` · Approved by ${selectedLeave.reviewed_by_name}` : ''}
            </p>
          )}

          {selectedRecord && (
            <div className="text-slate-600 space-y-0.5">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {selectedRecord.entry_time && (
                  <span>
                    Punch In: <strong>{format12Hour(selectedRecord.entry_time)}</strong>
                  </span>
                )}
                {selectedRecord.exit_time && (
                  <span>
                    Punch Out: <strong>{format12Hour(selectedRecord.exit_time)}</strong>
                  </span>
                )}
                <span>
                  Worked: <strong>{formatDuration(selectedRecord.worked_minutes)}</strong>
                </span>
                {selectedRecord.late_minutes > 0 && (
                  <span className="text-amber-700 font-semibold">
                    Late: +{selectedRecord.late_minutes}m
                  </span>
                )}
              </p>
              {selectedRecord.gate_pass_out && (
                <p className="text-indigo-700">
                  Gate Pass: {selectedRecord.gate_pass_out}–{selectedRecord.gate_pass_in || '—'} (
                  {selectedRecord.gate_pass_reason} · Approved by:{' '}
                  {selectedRecord.gate_pass_approved_by})
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
