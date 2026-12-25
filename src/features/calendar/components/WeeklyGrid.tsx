import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Event } from '../../../core/hooks/useDB';
import type { ThemeTokens } from '../../../core/themes';
import { useMinuteClock } from '../hooks/useMinuteClock';
import { daysCovered } from '../utils/eventSpan';
import { initialGridScrollTop, initialGridScrollLeft } from '../utils/gridScroll';
import { layoutWeek } from '../utils/weekLayout';

type Props = {
  events: Event[];
  weekStartDate: Date;
  theme: ThemeTokens;
  onEventClick: (event: Event) => void;
};

const HOUR_HEIGHT_BASE = 56; // px per hour at zoom 1
const TIME_COL_W = 44; // px
const ZOOM_MIN = 28;
const ZOOM_MAX = 120;

export const WeeklyGrid: React.FC<Props> = ({
  events,
  weekStartDate,
  theme,
  onEventClick,
}) => {
  const { t, i18n } = useTranslation();
  const EVENT_COLORS = (['indigo', 'violet', 'pink', 'amber', 'green', 'blue', 'red'] as const).map(
    (hue) => theme.dataViz[hue],
  );

  const [hourHeight, setHourHeight] = useState(HOUR_HEIGHT_BASE);
  const containerRef = useRef<HTMLDivElement>(null);
  const touchDistRef = useRef<number | null>(null);

  // ── Wheel zoom (ctrl+scroll or trackpad pinch = ctrlKey) ─────────────────
  const handleWheel = useCallback((e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -4 : 4;
      setHourHeight((h) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, h + delta)));
    }
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  // ── Touch pinch zoom ─────────────────────────────────────────────────────
  const handleTouchStart = useCallback((e: TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchDistRef.current = Math.hypot(dx, dy);
    }
  }, []);

  const handleTouchMove = useCallback((e: TouchEvent) => {
    if (e.touches.length === 2 && touchDistRef.current !== null) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scale = dist / touchDistRef.current;
      touchDistRef.current = dist;
      setHourHeight((h) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, h * scale)));
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    touchDistRef.current = null;
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
    };
  }, [handleTouchStart, handleTouchMove, handleTouchEnd]);

  const days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStartDate);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [weekStartDate]);

  const dayFormatter = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric' }),
    [i18n.language]
  );

  const hourFormatter = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', hour12: true }),
    [i18n.language]
  );

  const timeFormatter = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit' }),
    [i18n.language]
  );

  const { hourStart, hourEnd, days: blocksByDay } = useMemo(() => layoutWeek(events, days), [events, days]);
  const totalHours = hourEnd - hourStart;
  const gridH = totalHours * hourHeight;

  const now = useMinuteClock();
  const nowMinutes = (now.getHours() + now.getMinutes() / 60 - hourStart) * hourHeight;

  // Open the grid near the current time rather than at the earliest hour.
  useEffect(() => {
    const el = containerRef.current;
    // A container with no height yet (hidden or still laying out) has nothing to scroll.
    if (!el || el.clientHeight === 0) return;
    el.scrollTop = initialGridScrollTop(nowMinutes, el.clientHeight, totalHours * hourHeight);
    const todayColumn = days.findIndex((day) => day.toDateString() === new Date().toDateString());
    el.scrollLeft = initialGridScrollLeft(todayColumn, el.clientWidth, el.scrollWidth, TIME_COL_W);
    // Only on first paint: later zoom or navigation must not yank the scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Events arrive after the first paint and can add earlier hours above: keep the same time of day in view.
  const shownFrom = useRef(hourStart);
  useLayoutEffect(() => {
    const added = shownFrom.current - hourStart;
    shownFrom.current = hourStart;
    if (added && containerRef.current) containerRef.current.scrollTop += added * hourHeight;
    // Zooming changes hourHeight and must not move the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hourStart]);

  const today = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;

  const isToday = (day: Date) =>
    `${day.getFullYear()}-${day.getMonth()}-${day.getDate()}` === today;

  const formatEventTime = (ev: Event) => {
    const start = new Date(ev.startDate);
    if (!ev.endDate) return timeFormatter.format(start);
    const end = new Date(ev.endDate);
    if (daysCovered(ev).length > 1) {
      return `${dayFormatter.format(start)} ${timeFormatter.format(start)} – ${dayFormatter.format(end)} ${timeFormatter.format(end)}`;
    }
    return `${timeFormatter.format(start)}–${timeFormatter.format(end)}`;
  };

  return (
    <div style={{ position: 'relative' }}>
      {/* Zoom hint */}
      <div style={{ fontSize: '0.7rem', color: theme.colors.muted, marginBottom: 4, textAlign: 'right' }}>
        {t('calendarZoomHint', 'Ctrl+scroll or pinch to zoom')} · {Math.round((hourHeight / HOUR_HEIGHT_BASE) * 100)}%
      </div>

      <div
        ref={containerRef}
        role="region"
        tabIndex={0}
        aria-label={t('calendarWeeklyGridAria', 'Weekly calendar')}
        style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '70vh' }}
      >
        <div style={{ minWidth: 480, position: 'relative' }}>
          {/* Header row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `${TIME_COL_W}px repeat(7, 1fr)`,
              position: 'sticky',
              top: 0,
              zIndex: 10,
              backgroundColor: theme.colors.surface,
              borderBottom: `1.5px solid ${theme.colors.border}`,
            }}
          >
            <div style={{ height: 36 }} />
            {days.map((day, i) => (
              <div
                key={i}
                style={{
                  height: 36,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.8rem',
                  fontWeight: isToday(day) ? 700 : 400,
                  color: isToday(day) ? theme.colors.primary : theme.colors.text,
                  borderLeft: `1px solid ${theme.colors.border}`,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  padding: '0 2px',
                }}
              >
                {dayFormatter.format(day)}
              </div>
            ))}
          </div>

          {/* Grid body */}
          <div
            style={{
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: `${TIME_COL_W}px repeat(7, 1fr)`,
              height: gridH,
            }}
          >
            {/* Time labels column */}
            <div style={{ position: 'relative' }}>
              {Array.from({ length: totalHours }, (_, i) => (
                <div
                  key={i}
                  style={{
                    position: 'absolute',
                    top: i * hourHeight - 7,
                    left: 0,
                    width: TIME_COL_W,
                    fontSize: '0.65rem',
                    color: theme.colors.muted,
                    textAlign: 'right',
                    paddingRight: 6,
                    lineHeight: '1',
                  }}
                >
                  {hourFormatter.format(new Date(2000, 0, 1, hourStart + i))}
                </div>
              ))}
            </div>

            {/* Day columns */}
            {days.map((day, dayIdx) => (
              <div
                key={dayIdx}
                style={{
                  position: 'relative',
                  borderLeft: `1px solid ${theme.colors.border}`,
                  backgroundColor: isToday(day) ? `${theme.colors.primary}08` : 'transparent',
                }}
              >
                {/* Hour lines */}
                {Array.from({ length: totalHours }, (_, i) => (
                  <div
                    key={i}
                    style={{
                      position: 'absolute',
                      top: i * hourHeight,
                      left: 0,
                      right: 0,
                      height: 1,
                      backgroundColor: theme.colors.border,
                      opacity: 0.5,
                    }}
                  />
                ))}

                {/* Current time indicator */}
                {isToday(day) && nowMinutes >= 0 && nowMinutes <= gridH && (
                  <div
                    aria-hidden="true"
                    data-testid="now-line"
                    style={{
                      position: 'absolute',
                      top: nowMinutes,
                      left: 0,
                      right: 0,
                      height: 2,
                      backgroundColor: theme.colors.error,
                      zIndex: 5,
                    }}
                  />
                )}

                {/* Events */}
                {blocksByDay[dayIdx].map(({ event: ev, start, end, column, columns }, evIdx) => {
                  const top = (start - hourStart) * hourHeight;
                  const height = Math.max((end - start) * hourHeight, 20);
                  const color = EVENT_COLORS[evIdx % EVENT_COLORS.length];
                  const isSpacious = height >= 44;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onEventClick(ev)}
                      title={`${ev.title} · ${formatEventTime(ev)}`}
                      aria-label={`${ev.title}, ${formatEventTime(ev)}`}
                      style={{
                        position: 'absolute',
                        top,
                        left: `calc(${(column * 100) / columns}% + 2px)`,
                        width: `calc(${100 / columns}% - 4px)`,
                        height,
                        backgroundColor: `${color}22`,
                        border: `1.5px solid ${color}`,
                        borderRadius: 4,
                        padding: isSpacious ? '2px 4px' : '1px 4px',
                        fontSize: '0.7rem',
                        color: theme.colors.text,
                        textAlign: 'left',
                        cursor: 'pointer',
                        overflow: 'hidden',
                        zIndex: 2,
                        fontFamily: theme.typography.body.family,
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 600,
                          display: 'block',
                          overflow: 'hidden',
                          ...(isSpacious
                            ? { whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.3 }
                            : { textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
                        }}
                      >
                        {ev.title}
                      </span>
                      {isSpacious && (
                        <span style={{ display: 'block', fontSize: '0.65rem', color: theme.colors.text, marginTop: 1 }}>
                          {formatEventTime(ev)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default WeeklyGrid;
