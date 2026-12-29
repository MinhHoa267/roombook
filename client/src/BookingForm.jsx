import { useState } from 'react';
import { api, saveKey, savedKey } from './api.js';
import Dialog from './Dialog.jsx';
import { CLOSE, OPEN, clock, slots, toIso, vnDay, vnMinute } from './time.js';

function Field({ label, error, id, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}

export default function BookingForm({ rooms, draft, onClose, onSaved }) {
  const editing = Boolean(draft.id);
  const [form, setForm] = useState(() => ({
    roomId: draft.roomId,
    title: draft.title ?? '',
    organizer: draft.organizer ?? '',
    day: draft.startsAt ? vnDay(draft.startsAt) : draft.day,
    from: draft.startsAt ? vnMinute(draft.startsAt) : draft.from,
    to: draft.endsAt ? vnMinute(draft.endsAt) : Math.min(draft.from + 60, CLOSE),
    key: savedKey(),
  }));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (name) => (event) => setForm((f) => ({ ...f, [name]: event.target.value }));
  // Đổi giờ bắt đầu thì dời luôn giờ kết thúc, giữ nguyên thời lượng.
  const setFrom = (event) => setForm((f) => {
    const from = Number(event.target.value);
    return { ...f, from, to: Math.min(from + (f.to - f.from), CLOSE) };
  });
  const props = (name) => ({ id: name, value: form[name], 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? `${name}-error` : undefined });

  async function submit(event) {
    event.preventDefault();
    const found = {};
    if (form.title.trim().length < 3) found.title = 'Nội dung họp cần ít nhất 3 ký tự.';
    if (form.organizer.trim().length < 2) found.organizer = 'Tên người đặt cần ít nhất 2 ký tự.';
    if (!form.day) found.startsAt = 'Hãy chọn ngày.';
    if (!form.key.trim()) found.key = 'Nhập mã truy cập để lưu lịch.';
    setErrors(found);
    setMessage('');
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const key = form.key.trim();
      await api(editing ? `/bookings/${draft.id}` : '/bookings', {
        method: editing ? 'PUT' : 'POST',
        key,
        body: { roomId: form.roomId, title: form.title, organizer: form.organizer, startsAt: toIso(form.day, form.from), endsAt: toIso(form.day, Number(form.to)) },
      });
      saveKey(key);
      onSaved(form.day, editing ? 'Đã lưu thay đổi.' : 'Đã đặt phòng.');
    } catch (error) {
      setErrors(error.status === 401 ? { key: error.message } : error.fields ?? {});
      if (error.status !== 401) setMessage(error.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={editing ? 'Sửa lịch đặt' : 'Đặt phòng'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        {message && <p className="notice bad" role="alert">{message}</p>}
        <Field label="Nội dung họp" id="title" error={errors.title}>
          <input {...props('title')} onChange={set('title')} maxLength={100} autoFocus />
        </Field>
        <Field label="Người đặt" id="organizer" error={errors.organizer}>
          <input {...props('organizer')} onChange={set('organizer')} maxLength={60} autoComplete="name" />
        </Field>
        <Field label="Phòng" id="roomId" error={errors.roomId}>
          <select {...props('roomId')} onChange={set('roomId')}>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity} người)</option>)}
          </select>
        </Field>
        <div className="when">
          <Field label="Ngày" id="day"><input type="date" {...props('day')} min={vnDay()} onChange={set('day')} /></Field>
          <Field label="Từ" id="from"><select {...props('from')} onChange={setFrom}>{slots(OPEN, CLOSE - 15).map((m) => <option key={m} value={m}>{clock(m)}</option>)}</select></Field>
          <Field label="Đến" id="to"><select {...props('to')} onChange={set('to')}>{slots(Number(form.from) + 15, CLOSE).map((m) => <option key={m} value={m}>{clock(m)}</option>)}</select></Field>
        </div>
        {(errors.startsAt || errors.endsAt) && <p className="field-error">{errors.startsAt ?? errors.endsAt}</p>}
        <Field label="Mã truy cập" id="key" error={errors.key}>
          <input type="password" {...props('key')} onChange={set('key')} autoComplete="off" />
        </Field>
        <div className="actions">
          <button type="button" className="quiet" onClick={onClose}>Đóng</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Đặt phòng'}</button>
        </div>
      </form>
    </Dialog>
  );
}
