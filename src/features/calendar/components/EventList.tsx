import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../../core/context/ThemeContext';
import useAccessibility from '../../../core/hooks/useAccessibility';
import type { Event, Task } from '../../../core/hooks/useDB';
import type { CalendarFormat } from '../hooks/useCalendarFormat';
import { useEventForm } from '../hooks/useEventForm';
import { fieldsFromEvent, type EventPayload } from '../utils/eventFields';
import EventFormFields from './EventFormFields';
import { eventSpan, startOfDay } from '../utils/eventSpan';
import { calendarButtonStyle, panelStyle } from './calendarStyles';
import { HelpHeading } from './CalendarHelp';

export type EventListActions = {
  startEdit: (event: Event) => void;
  cancelEdit: () => void;
  save: (id: number, payload: EventPayload) => Promise<boolean>;
  remove: (event: Event) => Promise<boolean>;
};

type EditorProps = { event: Event; tasks: Task[]; actions: EventListActions };

const EventEditor: React.FC<EditorProps> = ({ event, tasks, actions }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const form = useEventForm(t, fieldsFromEvent(event));
  const wide = { padding: `${theme.spacing.xs}px ${theme.spacing.md}px` };
  const save = async () => {
    const payload = form.submit();
    if (payload && (await actions.save(event.id, payload))) actions.cancelEdit();
  };
  return (
    <li style={panelStyle(theme, theme.spacing.md)}>
      <EventFormFields form={form} tasks={tasks} />
      <div style={{ display: 'flex', gap: `${theme.spacing.sm}px`, marginTop: `${theme.spacing.sm}px` }}>
        <button type="button" onClick={save} style={calendarButtonStyle(theme, 'primary', { ...wide, color: theme.colors.background })}>
          {t('saveLabel')}
        </button>
        <button type="button" onClick={actions.cancelEdit} style={calendarButtonStyle(theme, 'plain', wide)}>
          {t('cancelLabel')}
        </button>
      </div>
    </li>
  );
};

type DeleteProps = { event: Event; actions: EventListActions };

/** Delete needs a second, explicit "Yes" so a stray tap never loses an event. */
const DeleteControl: React.FC<DeleteProps> = ({ event, actions }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [confirming, setConfirming] = useState(false);
  const tall = { minHeight: '44px' };
  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        aria-label={t('deleteNamed', { name: event.title })}
        style={calendarButtonStyle(theme, 'outlineAccent', tall)}
      >
        {t('deleteLabel')}
      </button>
    );
  }
  return (
    <>
      <span style={{ alignSelf: 'center', color: theme.colors.text, fontSize: '0.9rem' }}>
        {t('calendarConfirmDelete', { title: event.title })}
      </span>
      <button
        type="button"
        onClick={() => actions.remove(event).finally(() => setConfirming(false))}
        style={calendarButtonStyle(theme, 'danger', tall)}
      >
        {t('yesLabel')}
      </button>
      <button type="button" onClick={() => setConfirming(false)} style={calendarButtonStyle(theme, 'plain', tall)}>
        {t('cancelLabel')}
      </button>
    </>
  );
};

type CardProps = { event: Event; color: string; linkedTask: Task | undefined; format: CalendarFormat; actions: EventListActions };

const EventCard: React.FC<CardProps> = ({ event, color, linkedTask, format, actions }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { speak } = useAccessibility();
  const location = event.location ? ` ${t('calendarAtLocation', { location: event.location })}` : '';
  const tall = { minHeight: '44px' };
  return (
    <li style={{ ...panelStyle(theme, theme.spacing.md), backgroundColor: color }}>
      <div style={{ display: 'grid', gap: `${theme.spacing.xs}px`, minWidth: 0 }}>
        <div style={{ fontWeight: theme.typography.heading.weight, wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
          {event.title}
        </div>
        <div style={{ color: theme.colors.muted }}>{format.timeRange(event.startDate, event.endDate, true)}</div>
        {event.location ? <div>{t('calendarAtLocation', { location: event.location })}</div> : null}
        {event.description ? <div>{event.description}</div> : null}
        {linkedTask ? <div style={{ color: theme.colors.muted }}>{t('calendarLinkedTask', { title: linkedTask.title })}</div> : null}
      </div>
      <div style={{ display: 'flex', gap: `${theme.spacing.sm}px`, marginTop: `${theme.spacing.sm}px`, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => speak(`${event.title}. ${format.timeRange(event.startDate, event.endDate)}.${location}`)}
          style={calendarButtonStyle(theme, 'plain', tall)}
        >
          {t('calendarReadEvent')}
        </button>
        <button
          type="button"
          onClick={() => actions.startEdit(event)}
          aria-label={t('editNamed', { name: event.title })}
          style={calendarButtonStyle(theme, 'plain', tall)}
        >
          {t('editLabel')}
        </button>
        <DeleteControl event={event} actions={actions} />
      </div>
    </li>
  );
};

type Props = {
  events: Event[];
  tasks: Task[];
  palette: string[];
  editingId: number | null;
  format: CalendarFormat;
  actions: EventListActions;
};

const isPast = (event: Event, today: Date) => {
  const span = eventSpan(event);
  return span !== null && span.end <= today;
};

/**
 * Events from today on in start order, each readable aloud, editable in place, and deletable. Earlier ones wait
 * behind a button, latest first: listed with the rest, months of them buried what is coming.
 */
const EventList: React.FC<Props> = ({ events, tasks, palette, editingId, format, actions }) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [showPast, setShowPast] = useState(false);
  // The grid above already shows an empty calendar; a second "No events yet" under its own
  // heading only made the page longer. The same while events load: a heading that appears and
  // goes again on an empty calendar is a flicker.
  if (events.length === 0) return null;
  const today = startOfDay(new Date());
  // Each keeps the colour it has on the grid, which counts every event.
  const rows = events.map((event, index) => ({ event, color: palette[index % palette.length] }));
  const coming = rows.filter(({ event }) => !isPast(event, today));
  const past = rows.filter(({ event }) => isPast(event, today)).reverse();
  const list = (shown: typeof rows) => (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: `${theme.spacing.md}px`, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      {shown.map(({ event, color }) =>
        editingId === event.id ? (
          <EventEditor key={event.id} event={event} tasks={tasks} actions={actions} />
        ) : (
          <EventCard
            key={event.id}
            event={event}
            color={color}
            linkedTask={tasks.find((task) => task.id === event.taskId)}
            format={format}
            actions={actions}
          />
        )
      )}
    </ul>
  );
  return (
    <div style={{ display: 'grid', gap: `${theme.spacing.sm}px`, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <HelpHeading topic="events">{t('calendarEventsHeading')}</HelpHeading>
      {coming.length > 0 && list(coming)}
      {past.length > 0 && (
        <button
          type="button"
          aria-expanded={showPast}
          onClick={() => setShowPast((open) => !open)}
          style={calendarButtonStyle(theme, 'plain', { minHeight: '44px', justifySelf: 'start', padding: `0 ${theme.spacing.md}px` })}
        >
          {showPast ? t('calendarHidePast') : t('calendarShowPast', { count: past.length })}
        </button>
      )}
      {showPast && past.length > 0 && list(past)}
    </div>
  );
};

export default EventList;
