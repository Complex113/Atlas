-- The iPhone shell returns through its own scheme, and the handoff code it carries is bound to a
-- nonce generated for that one attempt so a link built by someone else cannot sign a phone in.
ALTER TABLE oauth_states ADD COLUMN native_nonce TEXT;
ALTER TABLE handoff_codes ADD COLUMN native_nonce TEXT;
