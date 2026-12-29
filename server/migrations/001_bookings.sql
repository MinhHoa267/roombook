-- btree_gist cho phép ràng buộc EXCLUDE dùng dấu "=" trên cột text cùng với "&&" trên khoảng giờ.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE bookings (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id    text        NOT NULL,
  title      text        NOT NULL,
  organizer  text        NOT NULL,
  starts_at  timestamptz NOT NULL,
  ends_at    timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_time_order CHECK (ends_at > starts_at),
  -- Cùng phòng mà khoảng giờ giao nhau thì database từ chối, kể cả khi hai người bấm cùng lúc.
  -- '[)' = tính giờ bắt đầu, không tính giờ kết thúc, nên lịch nối tiếp nhau vẫn hợp lệ.
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  )
);

CREATE INDEX bookings_starts_at_idx ON bookings (starts_at);
