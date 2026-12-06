-- migrate:up

-- Abgewiesene Eingänge an einen Verteiler, damit Listen-Admins sehen, wessen Mail nicht durchkam (sonst nur im Bounce beim Absender).
CREATE TABLE list_rejections (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  list_address  TEXT NOT NULL,
  reason        TEXT NOT NULL,
  header_from   TEXT,
  envelope_from TEXT NOT NULL,
  auth_result   TEXT NOT NULL,
  subject       TEXT,
  message_id    TEXT,
  rejected_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_list_rejections_rejected_at ON list_rejections (rejected_at);

-- migrate:down
