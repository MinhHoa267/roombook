import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Board from './Board.jsx';
import BookingForm from './BookingForm.jsx';
import CancelDialog from './CancelDialog.jsx';
import { CLOSE, OPEN, addDays, clock, longDay, vnDay, vnMinute } from './time.js';

export default function App() {
  const [day, setDay] = useState(vnDay());
  const [data, setData] = useState(null); // { day, rooms, bookings }
  const [error, setError] = useState('');
  const [now, setNow] = useState(new Date());
  const [draft, setDraft] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [notice, setNotice] = useState('');
  const [version, setVersion] = useState('');

  const load = useCallback(async (signal) => {
    try {
      const [rooms, bookings] = await Promise.all([api('/rooms', { signal }), api(`/bookings?date=${day}`, { signal })]);
      setData({ day, rooms, bookings });
      setError('');
    } catch (err) {
      if (!signal?.aborted) setError(err.message);
    }
  }, [day]);

  // Tải khi đổi ngày, rồi tự làm mới mỗi 30 giây để thấy lịch người khác vừa đặt.
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    const timer = setInterval(() => { setNow(new Date()); load(controller.signal); }, 30_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [load]);

  useEffect(() => { api('/health').then((h) => setVersion(h.version), () => {}); }, []);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const ready = data?.day === day;
  const bookings = ready ? data.bookings : [];
  const roomOf = (id) => data?.rooms.find((r) => r.id === id);
  const started = (b) => new Date(b.startsAt) <= now;

  function create(roomId = data.rooms[0].id, from) {
    const next = Math.ceil((vnMinute() + 1) / 15) * 15;
    const start = from ?? (day === vnDay() ? Math.min(Math.max(next, OPEN), CLOSE - 60) : 9 * 60);
    setDraft({ roomId, day, from: start });
  }

  return (
    <>
      <header>
        <div className="brand"><img src="/favicon.svg" alt="" width="32" height="32" /><span>RoomBook</span></div>
        <button type="button" className="primary" disabled={!data} onClick={() => create()}>Đặt phòng</button>
      </header>
      <main>
        <div className="toolbar">
          <h1>{longDay(day)}</h1>
          <div className="days">
            <button type="button" className="quiet" onClick={() => setDay(addDays(day, -1))} aria-label="Ngày trước">←</button>
            <button type="button" className="quiet" onClick={() => setDay(vnDay())} disabled={day === vnDay()}>Hôm nay</button>
            <button type="button" className="quiet" onClick={() => setDay(addDays(day, 1))} aria-label="Ngày sau">→</button>
            <input type="date" aria-label="Chọn ngày" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </div>
        </div>

        {error && (
          <div className="notice bad" role="alert">
            <span>{error}{ready && ' Đang hiện dữ liệu tải lần trước.'}</span>
            <button type="button" className="quiet" onClick={() => load()}>Thử lại</button>
          </div>
        )}
        {!ready && !error && <div className="loading" role="status"><p>Đang tải lịch...</p><i /><i /><i /><i /></div>}
        {ready && (
          <>
            <Board rooms={data.rooms} bookings={bookings} day={day} now={now} onCreate={create}
              onOpen={(b) => (started(b) ? setCancelling(b) : setDraft(b))} />
            <section>
              <h2>Lịch trong ngày</h2>
              {bookings.length === 0 && <p className="empty">Chưa có ai đặt phòng ngày này. Bấm vào một ô giờ ở trên để đặt.</p>}
              <ul className="list">
                {bookings.map((b) => (
                  <li key={b.id} className={`room-${b.roomId}`}>
                    <span className="time">{clock(vnMinute(b.startsAt))}-{clock(vnMinute(b.endsAt))}</span>
                    <div><strong>{b.title}</strong><span>{roomOf(b.roomId)?.name}, {b.organizer} đặt</span></div>
                    <div className="item-actions">
                      {!started(b) && <button type="button" className="quiet" aria-label={`Sửa ${b.title}`} onClick={() => setDraft(b)}>Sửa</button>}
                      <button type="button" className="quiet" aria-label={`Hủy ${b.title}`} onClick={() => setCancelling(b)}>Hủy</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
      <footer>Phiên bản {version ? version.slice(0, 7) : 'chưa rõ'}</footer>
      <div className="toast" role="status">{notice && <p>{notice}</p>}</div>
      {draft && <BookingForm rooms={data.rooms} draft={draft} onClose={() => setDraft(null)}
        onSaved={(savedDay, text) => { setDraft(null); setNotice(text); if (savedDay === day) load(); else setDay(savedDay); }} />}
      {cancelling && <CancelDialog booking={cancelling} room={roomOf(cancelling.roomId)} onClose={() => setCancelling(null)}
        onDone={() => { setCancelling(null); setNotice('Đã hủy lịch.'); load(); }} />}
    </>
  );
}
