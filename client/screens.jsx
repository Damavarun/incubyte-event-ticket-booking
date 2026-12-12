import React, { useState } from 'react';

const box = 'surface min-w-0 p-5';
const grid = 'layout-grid';
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const calendar = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const stubDay = new Intl.DateTimeFormat('en-IN', { day: '2-digit' });
const stubMonth = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' });
const price = (cents) => money.format(cents / 100);

function location(value) {
  const lastComma = value.lastIndexOf(',');
  if (lastComma === -1) return { venue: value, city: '' };
  return { venue: value.slice(0, lastComma).trim(), city: value.slice(lastComma + 1).trim() };
}

function EventTime({ value }) {
  const instant = new Date(value);
  return (
    <time dateTime={value} className="block text-sm">
      <span className="block font-medium">{calendar.format(instant)}</span>
      <span className="block text-stone-600">{clock.format(instant)}</span>
    </time>
  );
}


function PriceInput({ name, defaultValue, required }) {
  return <input name={name} type="number" min="0" step="0.01" required={required} defaultValue={defaultValue} />;
}

function DateStub({ value }) {
  const instant = new Date(value);
  return (
    <time dateTime={value} className="date-stub">
      <span className="sr-only">{calendar.format(instant)}</span>
      <span className="stub-day" aria-hidden="true">{stubDay.format(instant)}</span>
      <span className="stub-month" aria-hidden="true">{stubMonth.format(instant)}</span>
    </time>
  );
}

function TicketForm({ event, busy, closed, book }) {
  const [quantity, setQuantity] = useState('1');
  const tickets = Number(quantity);
  const valid = Number.isSafeInteger(tickets) && tickets >= 1 && tickets <= event.availableSeats;
  if (closed) return null;

  return (
    <form className="booking-panel" onSubmit={(submit) => {
      submit.preventDefault();
      if (valid && !busy) book(event.id, tickets);
    }}>
      <label>Tickets
        <input name="tickets" type="number" min="1" max={event.availableSeats} value={quantity}
          onChange={(change) => setQuantity(change.target.value)} required disabled={busy} />
      </label>
      <div className="ticket-total" aria-live="polite" aria-atomic="true">
        <p className="text-sm font-medium text-stone-600">Booking total</p>
        <p className="break-words text-lg font-bold tabular-nums">{valid ? price(event.priceCents * tickets) : '-'}</p>
      </div>
      <button className="book-button" aria-label={`Book tickets for ${event.name}`} disabled={busy || !valid}>
        Book tickets
      </button>
    </form>
  );
}

export function Events({ events, now, search, busy, loadState, filtered, customer, book }) {
  return (
    <section>
      <div className="events-heading">
        <h1 className="page-heading">Upcoming events</h1>
      </div>
      <form className={`${box} ${grid} filter-panel`} aria-label="Filter events" onSubmit={(event) => {
        event.preventDefault();
        const params = new URLSearchParams();
        for (const [key, value] of new FormData(event.currentTarget)) {
          if (value.trim()) params.set(key, ['from', 'to'].includes(key) ? new Date(value).toISOString() : value.trim());
        }
        search(params.toString());
      }} onReset={() => search('')}>
        <label>Event name<input name="name" placeholder="e.g. City Jazz Night" /></label>
        <label>Venue or city<input name="venue" placeholder="e.g. Chennai" /></label>
        <label>Category<input name="category" /></label>
        <details className="filter-wide">
          <summary className="filter-summary">Date and price filters</summary>
          <div className={`${grid} pt-3`}>
            <label>Starts from<input type="datetime-local" name="from" /></label>
            <label>Starts to<input type="datetime-local" name="to" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label>Min price (?)<PriceInput name="minPrice" /></label>
              <label>Max price (?)<PriceInput name="maxPrice" /></label>
            </div>
          </div>
        </details>
        <div className="filter-actions filter-wide">
          <button disabled={busy}>Search</button>
          <button disabled={busy} type="reset" className="secondary-button">Clear</button>
        </div>
      </form>
      {loadState === 'loading' && <p role="status" className="mb-4 text-stone-600">Loading events.</p>}
      {loadState === 'ready' && events.length === 0 && (
        <p className={box}>{filtered ? 'No events match these filters. Clear or adjust them to try again.' : 'No upcoming events are scheduled.'}</p>
      )}
      {loadState === 'ready' && events.length > 0 && (
        <p className="mb-3 text-sm font-semibold text-stone-600" role="status">{events.length} {events.length === 1 ? 'event' : 'events'}</p>
      )}
      <div className="event-programme">
        {events.map((event) => {
          const started = Date.parse(event.startsAt) <= now;
          const soldOut = event.availableSeats === 0;
          return (
            <article className="event-ticket" key={event.id}>
              <DateStub value={event.startsAt} />
              <div className="event-details">
                <p className="event-category">{event.category}</p>
                <h2 className="event-title">{event.name}</h2>
                <p className="event-venue">{event.venue}</p>
                <p className="event-time">{clock.format(new Date(event.startsAt))}</p>
              </div>
              <div className="event-checkout">
                <div className="event-price-row">
                  <p><strong>{event.priceCents === 0 ? 'Free' : price(event.priceCents)}</strong>
                    {event.priceCents > 0 && <span className="ml-1 text-sm text-stone-600">per ticket</span>}</p>
                  <p className="seat-status">
                    {started ? 'Started' : soldOut ? 'Sold out' : `${event.availableSeats} ${event.availableSeats === 1 ? 'seat' : 'seats'} left`}
                  </p>
                </div>
                {customer && <TicketForm event={event} busy={busy} closed={started || soldOut} book={book} />}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Bookings({ bookings, now, busy, loadState, cancel }) {
  return (
    <section>
      <h1 className="page-heading mb-5">My Bookings</h1>
      {loadState === 'loading' && <p role="status">Loading bookings.</p>}
      {loadState === 'ready' && bookings.length === 0 && <p className={box}>You have no bookings yet.</p>}
      <div className={grid}>
        {bookings.map((booking) => (
          <article className={box} key={booking.id}>
            <h2 className="event-title">{booking.eventName}</h2>
            <div className="mt-2"><EventTime value={booking.startsAt} /></div>
            <p className="my-3 text-sm">{booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'} � Total <strong>{price(booking.totalPriceCents)}</strong></p>
            <p className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${booking.status === 'confirmed' ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-100 text-stone-700'}`}>{booking.status}</p>
            {booking.status === 'confirmed' && Date.parse(booking.startsAt) > now && (
              <button type="button" disabled={busy} className="mt-3" onClick={() => cancel(booking.id)}>Cancel booking</button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function localDate(value) {
  if (!value) return '';
  const instant = new Date(value);
  return new Date(instant.getTime() - instant.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function EventForm({ event, busy, save }) {
  const address = location(event?.venue ?? '');
  return (
    <form className={`${box} ${grid} mb-6`} onSubmit={(submission) => {
      submission.preventDefault();
      const fields = Object.fromEntries(new FormData(submission.currentTarget));
      const { price: ticketPrice, startsAt, availableSeats, venue, city, ...details } = fields;
      const data = { ...details, venue: [venue.trim(), city.trim()].filter(Boolean).join(', '), startsAt: new Date(startsAt).toISOString(),
        priceCents: Math.round(Number(ticketPrice) * 100) };
      if (!event) data.availableSeats = Number(availableSeats);
      save(data);
    }}>
      <label>Event code<input name="code" defaultValue={event?.code} required /></label>
      <label>Name<input name="name" defaultValue={event?.name} required /></label>
      <label>Venue<input name="venue" defaultValue={address.venue} placeholder="e.g. City Hall" required /></label>
      <label>City<input name="city" defaultValue={address.city} placeholder="e.g. Chennai" /></label>
      <label>Category<input name="category" defaultValue={event?.category} required /></label>
      <label>Start time<input name="startsAt" type="datetime-local" defaultValue={localDate(event?.startsAt)} required /></label>
      <label>Ticket price (INR)<PriceInput name="price" defaultValue={event ? (event.priceCents / 100).toFixed(2) : ''} required /></label>
      {!event && <label>Available seats<input name="availableSeats" type="number" min="0" required /></label>}
      <div className="flex items-end"><button disabled={busy}>{event ? 'Save changes' : 'Create event'}</button></div>
    </form>
  );
}

export function Admin({ events, busy, change }) {
  const [selected, setSelected] = useState(null);
  const [version, setVersion] = useState(0);
  function clearForm() {
    setSelected(null);
    setVersion((current) => current + 1);
  }

  return (
    <section>
      <h1 className="page-heading mb-5">Manage events</h1>
      {selected && <button className="mb-4" type="button" disabled={busy} onClick={clearForm}>Back to create event</button>}
      <EventForm key={`${selected?.id ?? 'new'}-${version}`} event={selected} busy={busy} save={(data) => {
        if (selected) change(`/events/${selected.id}`, 'PUT', data, 'Event updated.', clearForm);
        else change('/events', 'POST', data, 'Event created.', clearForm);
      }} />
      <div className={grid}>
        {events.map((event) => (
          <article className={box} key={event.id}>
            <h2 className="event-title">{event.name}</h2>
            <p className="mt-1 break-words text-sm text-stone-600">{event.venue}</p>
            <div className="mt-1"><EventTime value={event.startsAt} /></div>
            <p className="mt-2 text-sm">{event.code} � {event.availableSeats} seats</p>
            <div className="my-3 flex gap-2">
              <button type="button" disabled={busy} onClick={() => setSelected(event)}>Edit</button>
              <button type="button" disabled={busy} className="bg-red-700 hover:bg-red-800"
                onClick={() => {
                  if (window.confirm(`Delete ${event.name}?`)) change(`/events/${event.id}`, 'DELETE', undefined, 'Event deleted.', clearForm);
                }}>Delete</button>
            </div>
            <form className="flex flex-wrap items-end gap-2" onSubmit={(submission) => {
              submission.preventDefault();
              const seats = Number(new FormData(submission.currentTarget).get('seats'));
              change(`/events/${event.id}/add-seats`, 'POST', { seats }, 'Seats added.');
            }}>
              <label className="min-w-0 flex-1">Additional seats<input type="number" name="seats" min="1" required /></label>
              <button disabled={busy}>Add seats</button>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
