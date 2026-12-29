import { useEffect } from 'react';
import { useStore } from '../app/store';
import { INVITE_NOTE, shareUrl } from '../domain/access';
import { haptic, openTelegram } from '../telegram/webapp';

/** Shares the invitation; nothing is shown when the group is full. */
export function AddMember() {
  const { access, refreshAccess } = useStore();
  // Somebody may have joined or left since the app was opened, and then the link is different.
  useEffect(() => {
    refreshAccess().catch(() => {});
  }, [refreshAccess]);

  const invite = access?.invite;
  if (!invite) return null;
  return (
    <div className="add-member">
      <InviteButton link={invite} />
    </div>
  );
}

export function InviteButton({ link }: { link: string }) {
  return (
    <>
      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => {
          haptic.tap();
          openTelegram(shareUrl(link));
        }}
      >
        Добавить участника
      </button>
      <p className="hint footnote">⚠️ {INVITE_NOTE}</p>
    </>
  );
}
