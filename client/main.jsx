import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { request } from './api.mjs';
import { Admin, Bookings, Events } from './screens.jsx';
import './styles.css';

function Header({ session, page, busy, navigate, signOut }) {
  const admin = session?.user.role === 'admin';
  const pages = [{ id: 'Events', label: 'Explore events' },
    admin ? { id: 'Admin', label: 'Manage events' } : { id: 'My Bookings', label: 'My bookings' }];
  return (
    <header className="site-header">
      <div className="site-bar mx-auto max-w-7xl px-4 sm:px-6">
        <span className="site-brand"><span className="ticket-mark" aria-hidden="true" />Event Ticket Booking System</span>
        {session && (
          <>
            <nav aria-label="Main navigation" className="site-nav">
              {pages.map(({ id, label }) => (
                <button key={id} aria-current={page === id ? 'page' : undefined}
                  disabled={busy} onClick={() => navigate(id)}>{label}</button>
              ))}
            </nav>
            <div className="site-account">
              {admin && <span className="account-role">Admin</span>}
              <button type="button" disabled={busy} onClick={signOut}>Sign out</button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}

function Credentials({ submit, busy }) {
  const [signup, setSignup] = useState(false);

  return (
    <section className="surface auth-panel mx-auto max-w-md p-6 sm:p-8">
      <h1 className="mb-6 text-3xl font-bold tracking-tight">{signup ? 'Create your account' : 'Sign in'}</h1>
      <form className="grid gap-4" onSubmit={(event) => {
        event.preventDefault();
        submit(Object.fromEntries(new FormData(event.currentTarget)), signup, () => setSignup(false));
      }}>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" minLength={signup ? 8 : undefined}
          autoComplete={signup ? 'new-password' : 'current-password'} required /></label>
        <button disabled={busy}>{signup ? 'Sign up' : 'Sign in'}</button>
      </form>
      <button type="button" className="text-action mt-4"
        onClick={() => setSignup(!signup)}>{signup ? 'Back to sign in' : 'Create an account'}</button>
    </section>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [page, setPage] = useState('Events');
  const [events, setEvents] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadState, setLoadState] = useState('loading');
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const api = (path, options) => request(path, { token: session?.token, ...options });

  useEffect(() => {
    if (!session) return;
    let active = true;
    setLoadState('loading');
    const path = page === 'My Bookings' ? '/bookings/me'
      : page === 'Admin' ? '/events/manage'
      : query ? `/events/search?${query}` : '/events';
    request(path, { token: session.token })
      .then((items) => {
        if (!active) return;
        (page === 'My Bookings' ? setBookings : setEvents)(items);
        setLoadState('ready');
      })
      .catch((error) => {
        if (!active) return;
        setLoadState('error');
        setNotice({ message: error.message, error: true });
      });
    return () => { active = false; };
  }, [session, page, query, reload]);

  async function perform(action, message, onError) {
    setNotice(null);
    setBusy(true);
    try {
      await action();
      setNotice({ message });
    } catch (error) {
      setNotice({ message: error.message, error: true });
      onError?.();
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    setSession(null);
    setPage('Events');
    setEvents([]);
    setBookings([]);
    setQuery('');
    setNotice(null);
  }

  function search(next) {
    setNotice(null);
    setEvents([]);
    setLoadState('loading');
    setQuery(next);
    setReload((current) => current + 1);
  }

  function navigate(next) {
    if (page === next) return;
    setNotice(null);
    setEvents([]);
    setBookings([]);
    setLoadState('loading');
    setPage(next);
  }

  return (
    <>
      <Header session={session} page={page} busy={busy} navigate={navigate} signOut={signOut} />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-9">
        {notice && (
          <p role={notice.error ? 'alert' : 'status'}
            className={`mb-5 rounded-lg p-3 ${notice.error ? 'bg-red-100 text-red-900' : 'bg-emerald-100 text-emerald-900'}`}>
            {notice.message}
          </p>
        )}
        {!session && <Credentials busy={busy} submit={(data, signup, done) => perform(async () => {
          const result = await request(signup ? '/auth/register' : '/auth/login', { method: 'POST', data });
          if (signup) done();
          else setSession(result);
        }, signup ? 'Account created. Sign in to continue.' : 'Signed in.')} />}
        {session && page === 'Events' && <Events events={events} now={now} search={search} busy={busy} loadState={loadState} filtered={Boolean(query)}
          customer={session.user.role === 'customer'} book={(id, tickets) => perform(async () => {
            await api(`/events/${id}/book`, { method: 'POST', data: { tickets } });
            setEvents(await api(query ? `/events/search?${query}` : '/events'));
          }, 'Tickets booked. Find them in My Bookings.', () => setReload((current) => current + 1))} />}
        {session && page === 'My Bookings' && <Bookings bookings={bookings} now={now} busy={busy} loadState={loadState}
          cancel={(id) => perform(async () => {
            await api(`/bookings/${id}/cancel`, { method: 'POST' });
            setBookings(await api('/bookings/me'));
          }, 'Booking cancelled.')} />}
        {session && page === 'Admin' && <Admin events={events} busy={busy}
          change={(path, method, data, message, onSuccess) => perform(async () => {
            await api(path, { method, data });
            onSuccess?.();
            setEvents(await api('/events/manage'));
          }, message)} />}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
