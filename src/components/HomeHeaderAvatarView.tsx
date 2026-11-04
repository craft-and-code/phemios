import { t } from "../i18n";
import { AccountAvatarFace } from "./AccountAvatarFace";
import "./HomeHeaderAvatar.css";
/** The account shortcut stays in the header independently of Home's widget visibility. */
export function HomeHeaderAvatarView(props: {
  name: string;
  avatarUrl?: string | undefined;
  identity?: unknown;
  active?: boolean | undefined;
}) {
  return (
    <a
      class="header-home-avatar"
      href="#/home"
      data-view-toggle="home"
      aria-label={t("Accueil")}
      title={t("Accueil")}
      aria-current={props.active ? "page" : undefined}
    >
      <AccountAvatarFace name={props.name} url={props.avatarUrl} identity={props.identity} />
    </a>
  );
}
