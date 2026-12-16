-- Optional fallback for the owner in the existing QWiQ Neon SQL editor.
-- Requires exactly one verified, active account. No password is set.
BEGIN;
DO $$
DECLARE owner_id BIGINT;
BEGIN
  SELECT id INTO STRICT owner_id FROM users
    WHERE LOWER(email)='owner@example.invalid'
      AND email_verified=1 AND auth_v13_verified=1 AND suspended=0;
  DELETE FROM sessions WHERE user_id=owner_id;
  INSERT INTO staff(user_id,role) VALUES(owner_id,'admin')
    ON CONFLICT(user_id) DO UPDATE SET role='admin';
END $$;
COMMIT;
SELECT email,role FROM users JOIN staff ON users.id=staff.user_id
WHERE LOWER(email)='owner@example.invalid';
