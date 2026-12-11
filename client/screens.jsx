import React, { useState } from 'react';

const box = 'rounded-2xl border border-stone-200 bg-white p-5 shadow-sm';
const grid = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';
const price = (cents) => (cents / 100).toFixed(2);
const date = (value) => new Date(value).toLocaleString();

function PriceInput({ name, defaultValue, required }) {
  return <input name={name} type="number" min="0" step="0.01" required={required} defaultValue={defaultValue} />;
}

export function Events({ events, now, search, busy, customer, book }) {
  return (
    <section>
      <h1 className="mb-5 text-3xl font-bold">Upcoming events</h1>
      <form className={`${box} ${grid} mb-6`} onSubmit={(event) => {
        event.preventDefault();
        const params = new URLSearchParams();
        for (const [key, value] of new FormData(event.currentTarget)) {
          if (value.trim()) params.set(key, ['from', 'to'].includes(key) ? new Date(value).toISOString() : value.trim());
        }
        search(params.toString());
      }} onReset={() => search('')}>
        <label>Name<input name="name" /></label>
        <label>Venue<input name="venue" /></label>
        <label>Category<input name="category" /></label>
        <label>Starts from<input type="datetime-local" name="from" /></label>
        <label>Starts through<input type="datetime-local" name="to" /></label>
        <div className="grid grid-cols-2 gap-3">
          <label>Min price<PriceInput name="minPrice" /></label>
          <label>Max price<PriceInput name="maxPrice" /></label>
        </div>
        <div className="flex gap-2">
          <button disabled={busy}>Search</button>
          <button disabled={busy} type="reset" className="bg-stone-200 text-stone-900 hover:bg-stone-300">Clear</button>
        </div>
      </form>
      {events.length === 0 && <p>No matching events.</p>}
      <div className={grid}>
        {events.map((event) => {
          const started = Date.parse(event.startsAt) <= now;
          return (
            <article className={box} key={event.id}>
              <p className="text-sm font-semibold text-indigo-700">{event.category}</p>
              <h2 className="mt-1 text-xl font-bold">{event.name}</h2>
              <p>{event.venue} · <time dateTime={event.startsAt}>{date(event.startsAt)}</time></p>
              <p className="my-3">Price {price(event.priceCents)} · {event.availableSeats} seats available</p>
              {customer && <form className="flex items-end gap-3" onSubmit={(submit) => {
                submit.preventDefault();
                book(event.id, Number(new FormData(submit.currentTarget).get('tickets')));
              }}>
                <label>Tickets<input name="tickets" type="number" min="1" max={event.availableSeats} defaultValue="1"
                  required disabled={busy || started || !event.availableSeats} /></label>
                <button disabled={busy || started || !event.availableSeats}>
                  {started ? 'Started' : event.availableSeats ? 'Book' : 'Sold out'}
                </button>
              </form>}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Bookings({ bookings, now, busy, cancel }) {
  return (
    <section>
      <h1 className="mb-5 text-3xl font-bold">My Bookings</h1>
      {bookings.length === 0 && <p>You have no bookings.</p>}
      <div className={grid}>
        {bookings.map((booking) => (
          <article className={box} key={booking.id}>
            <h2 className="text-xl font-bold">{booking.eventName}</h2>
            <p><time dateTime={booking.startsAt}>{date(booking.startsAt)}</time></p>
            <p className="my-3">{booking.tickets} tickets · Total {price(booking.totalPriceCents)}</p>
            <p className="capitalize">{booking.status}</p>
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
  return (
    <form className={`${box} ${grid} mb-6`} onSubmit={(submission) => {
      submission.preventDefault();
      const fields = Object.fromEntries(new FormData(submission.currentTarget));
      const { price: ticketPrice, startsAt, availableSeats, ...details } = fields;
      const data = { ...details, startsAt: new Date(startsAt).toISOString(),
        priceCents: Math.round(Number(ticketPrice) * 100) };
      if (!event) data.availableSeats = Number(availableSeats);
      save(data);
    }}>
      <label>Event code<input name="code" defaultValue={event?.code} required /></label>
      <label>Name<input name="name" defaultValue={event?.name} required /></label>
      <label>Venue<input name="venue" defaultValue={event?.venue} required /></label>
      <label>Category<input name="category" defaultValue={event?.category} required /></label>
      <label>Start time<input name="startsAt" type="datetime-local" defaultValue={localDate(event?.startsAt)} required /></label>
      <label>Ticket price<PriceInput name="price" defaultValue={event ? price(event.priceCents) : ''} required /></label>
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
      <h1 className="mb-5 text-3xl font-bold">Manage events</h1>
      {selected && <button className="mb-4" type="button" disabled={busy} onClick={clearForm}>Back to create event</button>}
      <EventForm key={`${selected?.id ?? 'new'}-${version}`} event={selected} busy={busy} save={(data) => {
        if (selected) change(`/events/${selected.id}`, 'PUT', data, 'Event updated.', clearForm);
        else change('/events', 'POST', data, 'Event created.', clearForm);
      }} />
      <div className={grid}>
        {events.map((event) => (
          <article className={box} key={event.id}>
            <h2 className="text-xl font-bold">{event.name}</h2>
            <p>{event.code} · {event.availableSeats} seats</p>
            <div className="my-3 flex gap-2">
              <button type="button" disabled={busy} onClick={() => setSelected(event)}>Edit</button>
              <button type="button" disabled={busy} className="bg-red-700 hover:bg-red-800"
                onClick={() => {
                  if (window.confirm(`Delete ${event.name}?`)) change(`/events/${event.id}`, 'DELETE', undefined, 'Event deleted.', clearForm);
                }}>Delete</button>
            </div>
            <form className="flex items-end gap-2" onSubmit={(submission) => {
              submission.preventDefault();
              const seats = Number(new FormData(submission.currentTarget).get('seats'));
              change(`/events/${event.id}/add-seats`, 'POST', { seats }, 'Seats added.');
            }}>
              <label>Additional seats<input type="number" name="seats" min="1" required /></label>
              <button disabled={busy}>Add seats</button>
            </form>
          </article>
        ))}
      </div>
    </section>
  );
}
