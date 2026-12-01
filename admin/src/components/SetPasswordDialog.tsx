// A super-admin types someone's new password (I.11): an app user's on their page, another admin's on
// Admins. Only where the server allows it (ADMIN_SET_PASSWORDS, never in production), so the screens
// offer it on `admin.canSetPasswords`.
//
// The password lives in this dialog and goes when it closes: it is never shown again, so the admin
// notes it or hands it over before saving. The reason goes in the audit log; the password never does.
import { useState, type ReactNode } from 'react';
import { errorMessage } from '@/api/errors';
import { Field } from '@/components/Field';
import { Modal } from '@/components/Modal';
import { NOTE_MAX } from '@/components/NoteDialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

const PASSWORD_MAX = 128;

export function SetPasswordDialog({ who, description, minLength, pending, error, onConfirm, onClose }: {
  who: string;
  description: ReactNode;
  /** 8 for an app user, 12 for an admin: the server's own rules. */
  minLength: number;
  pending: boolean;
  error?: unknown;
  onConfirm: (input: { newPassword: string; note: string }) => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [note, setNote] = useState('');
  const reason = note.trim();
  const tooShort = password.length > 0 && password.length < minLength;
  // The server asks for at least 3 characters of reason.
  const valid = password.length >= minLength && reason.length >= 3;

  return (
    <Modal title={`Set a new password for ${who}`} description={description} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onConfirm({ newPassword: password, note: reason });
        }}
      >
        <Field
          id="new-password"
          label="New password"
          type={shown ? 'text' : 'password'}
          // Not the admin's own password: browsers must not fill it in.
          autoComplete="new-password"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={PASSWORD_MAX}
          value={password}
          hint={`At least ${minLength} characters.${tooShort ? ` ${minLength - password.length} more to go.` : ''}`}
          onChange={(event) => setPassword(event.target.value)}
        />
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} />
          Show the password
        </label>

        <div>
          <label htmlFor="password-note" className="block font-medium">Reason</label>
          <Textarea
            id="password-note"
            className="mt-1.5"
            value={note}
            maxLength={NOTE_MAX}
            required
            aria-describedby="password-note-hint"
            onChange={(event) => setNote(event.target.value)}
          />
          <p id="password-note-hint" className="mt-1 text-muted-foreground">
            Recorded in the audit log with your name. The password is not.
          </p>
        </div>

        {error ? <p role="alert" className="text-destructive">{errorMessage(error)}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" disabled={!valid || pending}>{pending ? 'Saving…' : 'Set the password'}</Button>
        </div>
      </form>
    </Modal>
  );
}
