-- Keep admission work independent of terminal/expired history. Limits remain transactional.
CREATE INDEX applications_active_session ON applications(session_id) WHERE terminal_at IS NULL;
CREATE INDEX applications_created_at ON applications(created_at);
CREATE INDEX sessions_created_at ON sessions(created_at);
CREATE INDEX session_credentials_expires_at ON session_credentials(expires_at);

-- Readiness counts exact outstanding work; sent history does not belong in the range scan.
CREATE INDEX outbox_stalled ON outbox(created_at) WHERE status IN ('pending','leased');
