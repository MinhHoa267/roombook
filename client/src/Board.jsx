import { CLOSE, OPEN, clock, vnDay, vnMinute } from './time.js';

const SPAN = CLOSE - OPEN;
const HOURS = Array.from({ length: SPAN / 60 }, (_, i) => OPEN + i * 60);
const percent = (minute) => `${((minute - OPEN) / SPAN) * 100}%`;

// Mỗi phòng một hàng, trục ngang là giờ mở cửa. Bấm vào giờ trống để đặt, bấm vào lịch để sửa.
export default function Board({ rooms, bookings, day, now, onCreate, onOpen }) {
  const today = vnDay(now);
  const minute = vnMinute(now);
  const showNow = day === today && minute >= OPEN && minute <= CLOSE;
  const isPast = (hour) => day < today || (day === today && hour < minute);

  return (
    <div className="board-scroll" tabIndex={0} role="region" aria-label="Lịch các phòng theo giờ">
      <div className="board">
        <div className="hours" aria-hidden="true">
          {HOURS.map((hour) => <span key={hour} style={{ left: percent(hour) }}>{clock(hour)}</span>)}
        </div>
        {rooms.map((room) => (
          <div className={`row room-${room.id}`} key={room.id}>
            <div className="row-name"><strong>{room.name}</strong><span>{room.capacity} người</span></div>
            <div className="track">
              {HOURS.map((hour) => (
                <button key={hour} type="button" className="slot" disabled={isPast(hour)}
                  style={{ left: percent(hour), width: `${(60 / SPAN) * 100}%` }}
                  aria-label={`Đặt ${room.name} lúc ${clock(hour)}`}
                  onClick={() => onCreate(room.id, hour)} />
              ))}
              {bookings.filter((b) => b.roomId === room.id).map((b) => {
                const from = vnMinute(b.startsAt);
                const to = vnMinute(b.endsAt);
                return (
                  <button key={b.id} type="button" className="booking" onClick={() => onOpen(b)}
                    title={`${clock(from)}-${clock(to)} ${b.title} (${b.organizer})`}
                    style={{ left: percent(from), width: `${((to - from) / SPAN) * 100}%` }}>
                    <span>{b.title}</span>
                  </button>
                );
              })}
              {showNow && <i className="now" style={{ left: percent(minute) }} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
