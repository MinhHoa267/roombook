import { useState } from 'react';
import { api, saveKey, savedKey } from './api.js';
import Dialog from './Dialog.jsx';
import { clock, longDay, vnDay, vnMinute } from './time.js';

export default function CancelDialog({ booking, room, onClose, onDone }) {
  const [key, setKey] = useState(savedKey());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/bookings/${booking.id}`, { method: 'DELETE', key: key.trim() });
      saveKey(key.trim());
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title="Hủy lịch này?" onClose={onClose}>
      <form onSubmit={submit}>
        <p><strong>{booking.title}</strong><br />{room?.name}, {clock(vnMinute(booking.startsAt))}-{clock(vnMinute(booking.endsAt))}, {longDay(vnDay(booking.startsAt))}</p>
        <p>Hủy xong không lấy lại được, người khác có thể đặt giờ này.</p>
        {error && <p className="notice bad" role="alert">{error}</p>}
        <div className="field">
          <label htmlFor="cancel-key">Mã truy cập</label>
          <input id="cancel-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required />
        </div>
        <div className="actions">
          <button type="button" className="quiet" onClick={onClose}>Giữ lại</button>
          <button type="submit" className="danger" disabled={busy}>{busy ? 'Đang hủy...' : 'Hủy lịch'}</button>
        </div>
      </form>
    </Dialog>
  );
}
