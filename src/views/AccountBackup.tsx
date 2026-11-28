import { AccountBackupView } from "../components/AccountBackupView";
import { useLibrary } from "../library/context";
import { t } from "../i18n";
import { canRestoreAccount, createAccountBackupTransfer } from "../library/account-backup-transfer";
import { requireAccountBackup } from "../library/library-tools";
import {
  applyLibraryDocument,
  cancelLibraryDocument,
  exportLibraryDocument,
  previewLibraryDocument,
} from "../platform/desktop";
/** Native per-account archives are independent of shared installation administration. */
export function AccountBackup() {
  const library = useLibrary();
  const transfer = createAccountBackupTransfer({
    source: library.source,
    owner: library.session,
    require: async (source, owner) => {
      await requireAccountBackup(source, owner);
      if (library.source() === source && library.session() === owner)
        await library.savedSettings.flush();
    },
    export: (source, owner) => exportLibraryDocument(source, owner, "account"),
    preview: (source, owner) => previewLibraryDocument(source, owner, "account"),
    apply: async (source, owner, ticket) => {
      if (
        !canRestoreAccount(
          [
            library.player.state().status,
            library.radio.status(),
            library.podcast.status(),
            library.albumVideo.status(),
          ],
          (library.mtv.active() && !library.mtv.paused()) || library.networkAudio.active(),
        )
      )
        throw Error(t("Arrêtez la lecture avant de restaurer les données de votre compte."));
      return applyLibraryDocument(source, owner, ticket);
    },
    cancel: cancelLibraryDocument,
    applied: async (source) => {
      await library.savedSettings.reload();
      await library.sync(source);
    },
  });
  return (
    <AccountBackupView
      name={library.savedSettings.accountName() ?? library.session()?.account.username ?? ""}
      connected={!!library.session()}
      readOnly={library.session()?.account.role === "auditor"}
      busy={transfer.busy()}
      preview={transfer.preview()}
      confirm={transfer.confirm()}
      error={transfer.error()}
      message={transfer.message()}
      onExport={() => void transfer.export()}
      onExamine={() => void transfer.examine()}
      onAskRestore={transfer.askRestore}
      onRestore={() => void transfer.restore()}
      onCancel={transfer.cancel}
      onDismissConfirmation={transfer.dismissConfirmation}
    />
  );
}
