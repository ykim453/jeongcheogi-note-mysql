-- Replace the example password before executing in your own MySQL console.
CREATE DATABASE IF NOT EXISTS jeongcheogi_note CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'jeongcheogi_app'@'localhost' IDENTIFIED BY 'REPLACE_WITH_YOUR_PASSWORD';
GRANT ALL PRIVILEGES ON jeongcheogi_note.* TO 'jeongcheogi_app'@'localhost';
-- Managed/cloud MySQL hosts may provide a database and user already.
-- Do not run CREATE USER against an unrelated project or existing account.
