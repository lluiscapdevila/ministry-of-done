-- Dossier polling reads one application; do not scan all retained visitor history.
CREATE INDEX archive_batches_application ON archive_batches(application_id);
CREATE INDEX outbox_application_status ON outbox(application_id,status);
