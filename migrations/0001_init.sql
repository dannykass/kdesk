-- K Desk 0001: schema + default data (applied automatically by `npm run deploy`)
-- Default data is English. Installing with Korean (setup wizard) translates it (src/i18n.ts).

/* ───────── 상담사 ───────── */
CREATE TABLE agents (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,                       -- 상담사 앱에 보이는 이름
  public_name   TEXT,                                -- 유저 채팅 말풍선에 보이는 이름 (비우면 언어별 기본 이름)
  role          TEXT NOT NULL DEFAULT 'agent',       -- admin | agent | viewer
  langs         TEXT NOT NULL DEFAULT '',            -- 자동 배정 언어 (예: ja,en)
  active        INTEGER NOT NULL DEFAULT 1,
  status        TEXT NOT NULL DEFAULT 'active',      -- invited | active
  invited_by    TEXT,
  invited_at    INTEGER,
  joined_at     INTEGER,
  prefs         TEXT NOT NULL DEFAULT '{}',          -- 상담사별 화면 설정 JSON
  password_hash TEXT,                                -- pbkdf2$반복$솔트$해시
  invite_hash   TEXT,                                -- 초대·비밀번호 재설정 링크 토큰의 해시
  invite_expires INTEGER,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until  INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 로그인 세션 (쿠키 값의 SHA-256 해시만 저장)
CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,
  agent_id    INTEGER NOT NULL REFERENCES agents(id),
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at  INTEGER NOT NULL
);
CREATE INDEX idx_sessions_agent ON sessions(agent_id);

/* ───────── 앱 (SDK 를 붙이는 게임·플랫폼, 헬프쉬프트의 Platform ID 와 같음) ───────── */
CREATE TABLE apps (
  id          TEXT PRIMARY KEY,                    -- 공개 App ID (SDK Install 에 넣음)
  name        TEXT NOT NULL,
  game_env    TEXT NOT NULL DEFAULT 'live',        -- live | dev (QA 빌드용 앱은 dev — 유저·티켓이 따로 저장됨)
  secret      TEXT NOT NULL,                       -- 신원 확인 키 (user_auth_token = HMAC-SHA256(user_id, secret) hex)
  verify      INTEGER NOT NULL DEFAULT 0,          -- 1 = 신원 확인 필수
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 기기 푸시 토큰 (답장 알림 FCM · APNs 직접 발송)
CREATE TABLE push_tokens (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_id   INTEGER NOT NULL,
  usn          TEXT,
  game_env     TEXT NOT NULL DEFAULT 'live',
  provider     TEXT NOT NULL,                       -- fcm | apns
  platform     TEXT NOT NULL DEFAULT '',            -- android | ios
  token        TEXT NOT NULL UNIQUE,
  app_version  TEXT,
  fail_count   INTEGER NOT NULL DEFAULT 0,
  last_sent_at INTEGER,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_push_tokens_contact ON push_tokens(contact_id, updated_at);

/* ───────── 유저 · 티켓 ───────── */
-- 문의한 유저 (로그인 = 게임 유저 ID, 비로그인 = 기기 기준)
CREATE TABLE contacts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  identifier  TEXT NOT NULL UNIQUE,
  usn         TEXT,                                  -- 게임 유저 ID (JWT external_id)
  name        TEXT,
  email       TEXT,
  note        TEXT,
  fields      TEXT NOT NULL DEFAULT '{}',            -- 상담사 입력 필드 값 JSON
  game_env    TEXT NOT NULL DEFAULT 'live',          -- live | dev (게임 서버 구분)
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_contacts_usn ON contacts(usn);

CREATE TABLE categories (
  code        TEXT PRIMARY KEY,                      -- 문의 화면 문의 유형 id 와 같음
  name_ko     TEXT NOT NULL,
  sensitive   INTEGER NOT NULL DEFAULT 0,
  sort        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE tickets (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_id        INTEGER REFERENCES contacts(id),
  usn               TEXT,
  email             TEXT,
  channel           TEXT NOT NULL DEFAULT 'webview',   -- webview | anon | email | system
  lang              TEXT,                              -- ja | zh-hant | zh-hans | en | ko
  subject           TEXT,
  category          TEXT,
  priority          TEXT NOT NULL DEFAULT 'normal',    -- low | normal | high | urgent
  status            TEXT NOT NULL DEFAULT 'new',       -- new | open | pending_user | solved | closed
  assignee          TEXT,                              -- 상담사 이메일
  labels            TEXT NOT NULL DEFAULT '[]',        -- 태그 JSON 배열
  attrs             TEXT NOT NULL DEFAULT '{}',        -- 앱·게임 서버가 넘긴 값 JSON
  incident_id       INTEGER REFERENCES tickets(id),    -- 장애 부모 티켓
  is_incident       INTEGER NOT NULL DEFAULT 0,
  csat              INTEGER,
  game_env          TEXT NOT NULL DEFAULT 'live',
  created_at        INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at        INTEGER NOT NULL DEFAULT (unixepoch()),
  first_response_at INTEGER,
  solved_at         INTEGER,
  last_user_msg_at  INTEGER,
  last_agent_msg_at INTEGER,
  last_reply_by     TEXT                               -- agent | ai
);
CREATE INDEX idx_tickets_status   ON tickets(status, updated_at);
CREATE INDEX idx_tickets_contact  ON tickets(contact_id, id);
CREATE INDEX idx_tickets_usn      ON tickets(usn);
CREATE INDEX idx_tickets_category ON tickets(category, created_at);
CREATE INDEX idx_tickets_incident ON tickets(incident_id);
CREATE INDEX idx_tickets_game_env ON tickets(game_env, status);

CREATE TABLE messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id   INTEGER NOT NULL REFERENCES tickets(id),
  sender      TEXT NOT NULL,              -- user | agent | ai | system
  agent_id    INTEGER REFERENCES agents(id),
  kind        TEXT,                       -- form | ai_memo | ai_draft | null
  ref_id      INTEGER,                    -- AI 메모·초안이 참고한 메시지
  body        TEXT NOT NULL,
  internal    INTEGER NOT NULL DEFAULT 0, -- 1 = 내부 메모
  attachments TEXT,                       -- JSON: [{key, name, mime, size}]
  meta        TEXT,                       -- JSON: 접수 양식 원본 {category, answers:[{id, value}], email}
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_messages_ticket ON messages(ticket_id, id);
CREATE UNIQUE INDEX idx_messages_ai_ref ON messages(ref_id, kind) WHERE ref_id IS NOT NULL;

-- 모든 변경 이력 (누가, 무엇을, 전→후)
CREATE TABLE ticket_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id   INTEGER NOT NULL REFERENCES tickets(id),
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL,
  before_val  TEXT,
  after_val   TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_events_ticket ON ticket_events(ticket_id, id);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE tags (
  name        TEXT PRIMARY KEY,
  color       TEXT NOT NULL DEFAULT '#2563eb',
  description TEXT,
  system      INTEGER NOT NULL DEFAULT 0,        -- 1 = 자동으로 붙는 태그 (삭제 불가)
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 유저 필드: system = 게임·앱이 넘기는 값 / custom = 상담사 입력
CREATE TABLE user_fields (
  key          TEXT PRIMARY KEY,
  label        TEXT NOT NULL,
  type         TEXT NOT NULL DEFAULT 'text',     -- text | number | select | checkbox | date
  options      TEXT NOT NULL DEFAULT '[]',
  source       TEXT NOT NULL DEFAULT 'custom',   -- system | custom
  show_in_list INTEGER NOT NULL DEFAULT 0,
  active       INTEGER NOT NULL DEFAULT 1,
  sort         INTEGER NOT NULL DEFAULT 0,
  client_key   TEXT                              -- SDK SetUserAttributes 로 넘어오는 값 이름
);

CREATE TABLE job_errors (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL,
  ticket_id   INTEGER,
  message_id  INTEGER,
  error       TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_job_errors_created ON job_errors(created_at);

CREATE TABLE macros (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT NOT NULL,
  folder       TEXT NOT NULL DEFAULT '',
  category     TEXT,
  bodies       TEXT NOT NULL DEFAULT '{}',        -- JSON { ja, zh-hant, en, ko }
  status_after TEXT,
  add_tags     TEXT NOT NULL DEFAULT '[]',
  active       INTEGER NOT NULL DEFAULT 1,
  sort         INTEGER NOT NULL DEFAULT 0,
  use_count    INTEGER NOT NULL DEFAULT 0,
  created_by   TEXT,
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 티켓 뷰 (뷰마다 보기 조건)
CREATE TABLE views (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  key         TEXT UNIQUE,
  name        TEXT NOT NULL,
  conditions  TEXT NOT NULL DEFAULT '{"all":[],"any":[]}',
  sort        INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  alert       INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

/* ───────── Default data (English) ───────── */
INSERT INTO categories (code, name_ko, sensitive, sort) VALUES
  ('payment_inquiry', 'Payment',        1, 1),
  ('login_issue',     'Login',          0, 2),
  ('missing_reward',  'Missing reward', 1, 3),
  ('complaint',       'Complaint',      0, 4),
  ('game_question',   'Game question',  0, 5),
  ('game_error',      'Bug / error',    0, 6),
  ('other',           'Other',          0, 7);

INSERT INTO settings (key, value) VALUES
  ('auto_solve_hours', '48'),
  ('auto_close_days', '7'),
  ('sla_first_response_hours', '4'),
  ('incident_threshold', '30'),
  ('incident_window_min', '10'),
  ('kb', ''),
  ('ui_lang', 'en'),
  ('persona_names', '{"ja":"Support","zh-hant":"Support","en":"Support","ko":"Support"}'),
  ('integration', '{}'),
  ('reply_templates', '{"enabled":true,
 "greeting":{"ja":"お問い合わせいただきありがとうございます。\n{service}カスタマーサポートの{agent_name}です。","zh-hant":"感謝您的來信。\n我是{service}客服{agent_name}。","en":"Thank you for contacting {service} Support.\nThis is {agent_name}.","ko":"안녕하세요, {service} 고객센터 {agent_name}입니다."},
 "closing":{"ja":"今後とも{service}をよろしくお願いいたします。","zh-hant":"感謝您對{service}的支持。","en":"Best regards,\n{service} Support","ko":"감사합니다."}}');

INSERT INTO tags (name, color, description, system) VALUES
  ('auto_replied',    '#30a46c', 'Auto-replied by AI or a rule', 1),
  ('unclear_content', '#8e8c99', 'AI guideline: unclear request', 1),
  ('login_basic',     '#3e63dd', 'AI guideline: simple login issue', 1),
  ('abusive',         '#e5484d', 'AI guideline: abusive / threatening', 1),
  ('ja',              '#e5484d', 'Assigned language: Japanese (auto)', 1),
  ('zh-hant',         '#f5a524', 'Assigned language: Traditional Chinese (auto)', 1),
  ('en',              '#3e63dd', 'Assigned language: English / other (auto)', 1),
  ('ko',              '#12a594', 'Assigned language: Korean (auto)', 1),
  ('vip',             '#f5a524', 'VIP player', 0),
  ('bug_report',      '#e5484d', 'Bug to forward to developers', 0),
  ('refund_done',     '#12a594', 'Refund completed', 0);

INSERT INTO user_fields (key, label, type, options, source, show_in_list, sort, client_key) VALUES
  ('usn',            'User ID',        'text',   '[]', 'system', 0, 1,  NULL),
  ('email',          'Email',          'text',   '[]', 'system', 0, 2,  NULL),
  ('purchase_level', 'Purchase level', 'number', '[]', 'system', 1, 3,  'purchase_level'),
  ('total_payment',  'Total spent',    'number', '[]', 'system', 0, 4,  'total_payment'),
  ('user_level',     'Player level',   'number', '[]', 'system', 0, 5,  'user_level'),
  ('device_locale',  'Device language','text',   '[]', 'system', 0, 6,  'locale'),
  ('platform',       'Platform',       'text',   '[]', 'system', 0, 7,  'platform'),
  ('device_model',   'Device',         'text',   '[]', 'system', 0, 8,  'device_model'),
  ('os_version',     'OS',             'text',   '[]', 'system', 0, 9,  'os_version'),
  ('app_version',    'App version',    'text',   '[]', 'system', 0, 10, 'app_version'),
  ('country',        'Country',        'text',   '[]', 'system', 0, 11, 'country'),
  ('device_id',      'Device ID',      'text',   '[]', 'system', 0, 13, 'device_id'),
  ('account_status', 'Account status', 'select', '["Normal","Watch","Banned"]', 'custom', 0, 20, NULL),
  ('memo',           'Agent memo',     'text',   '[]', 'custom', 0, 21, NULL);

INSERT INTO macros (name, folder, category, bodies, status_after, add_tags, sort) VALUES
('Ask for more details', 'General', NULL,
 '{"ko":"확인을 위해 아래 내용을 알려 주세요.\n・문제가 생긴 일시\n・오류 메시지나 화면 스크린샷","en":"To look into this, could you share the following?\n- When it happened\n- The error message or a screenshot","ja":"確認のため、以下をお知らせいただけますでしょうか。\n・発生日時\n・エラーメッセージや画面のスクリーンショット","zh-hant":"為了確認，請提供以下資訊：\n・發生時間\n・錯誤訊息或畫面截圖"}',
 'pending_user', '[]', 1),
('Basic login help', 'Login', 'login_issue',
 '{"ko":"아래 방법을 먼저 시도해 주세요.\n・앱을 최신 버전으로 업데이트\n・기기 재시작\n・이전과 같은 방식으로 로그인\n\n그래도 안 되면 로그인 방식과 오류 메시지를 알려 주세요.","en":"Please try the following first:\n- Update the app to the latest version\n- Restart your device\n- Log in with the same method you used before\n\nIf it still fails, let us know your login method and the error message.","ja":"以下をお試しください。\n・アプリを最新版に更新\n・端末を再起動\n・以前と同じ方法でログイン\n\n解決しない場合は、ログイン方法とエラーメッセージを教えてください。","zh-hant":"請先嘗試以下方法：\n・將App更新至最新版本\n・重新啟動裝置\n・使用與之前相同的方式登入\n\n若仍無法解決，請告訴我們登入方式與錯誤訊息。"}',
 'pending_user', '[]', 2),
('Checking purchase', 'Payment', 'payment_inquiry',
 '{"ko":"결제 내역을 확인하고 있어요. 확인되는 대로 다시 연락드릴게요.","en":"We are checking your purchase record and will get back to you shortly.","ja":"ご購入の履歴を確認いたします。確認でき次第、改めてご連絡いたします。","zh-hant":"我們正在確認您的購買紀錄，確認後會再與您聯繫。"}',
 'open', '[]', 3),
('Resolved — closing', 'General', NULL,
 '{"ko":"문제가 해결되어 다행이에요. 다른 궁금한 점이 있으면 언제든 문의해 주세요.","en":"We are glad the issue has been resolved. Feel free to contact us anytime.","ja":"問題が解決したとのこと、安心いたしました。またお困りのことがございましたら、いつでもお問い合わせください。","zh-hant":"很高興問題已經解決。若有其他問題，歡迎隨時與我們聯繫。"}',
 'solved', '[]', 4);

INSERT INTO views (key, name, sort, alert, conditions) VALUES
  ('mine',       'Assigned to me',        10, 0, '{"all":[{"field":"assignee","op":"is","value":"me"},{"field":"status","op":"in","value":["new","open"]}],"any":[]}'),
  ('unassigned', 'Unassigned',            20, 0, '{"all":[{"field":"status","op":"in","value":["new","open"]},{"field":"assignee","op":"is","value":"none"},{"field":"incident","op":"is","value":"not_parent"}],"any":[]}'),
  ('sla',        'SLA at risk',           30, 1, '{"all":[{"field":"status","op":"in","value":["new","open"]},{"field":"first_response","op":"is","value":"overdue"},{"field":"incident","op":"is","value":"not_parent"}],"any":[]}'),
  ('sensitive',  'Payments & rewards',    40, 0, '{"all":[{"field":"status","op":"in","value":["new","open"]},{"field":"category","op":"in","value":["payment_inquiry","missing_reward"]}],"any":[]}'),
  ('incidents',  'Incidents',             50, 1, '{"all":[{"field":"incident","op":"is","value":"parent"},{"field":"status","op":"not_in","value":["closed"]}],"any":[]}'),
  ('open',       'All open',              60, 0, '{"all":[{"field":"status","op":"in","value":["new","open"]},{"field":"incident","op":"is","value":"not_parent"}],"any":[]}'),
  ('ai_waiting', 'Waiting after AI reply',70, 0, '{"all":[{"field":"status","op":"in","value":["pending_user"]},{"field":"last_reply_by","op":"is","value":"ai"}],"any":[]}'),
  ('pending',    'Waiting on user',       80, 0, '{"all":[{"field":"status","op":"in","value":["pending_user"]}],"any":[]}'),
  ('solved',     'Solved',                90, 0, '{"all":[{"field":"status","op":"in","value":["solved"]}],"any":[]}'),
  ('closed',     'Closed',               100, 0, '{"all":[{"field":"status","op":"in","value":["closed"]}],"any":[]}'),
  ('all',        'All tickets',          110, 0, '{"all":[],"any":[]}');
