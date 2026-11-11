import { wikipediaLinks, type WikipediaArticle } from "../encyclopedia/wikipedia";
import { t, locale } from "../i18n";
/** Attribution stays attached to every displayed Wikipedia excerpt. */
export function WikipediaAttribution(props: { article: WikipediaArticle; label?: string }) {
  const links = () => wikipediaLinks(props.article);
  return (
    <div class="wikipedia-attribution">
      <a href={links().article} target="_blank" rel="noreferrer">
        {props.label ?? t("Article original")}
      </a>
      <a href={links().authors} target="_blank" rel="noreferrer">
        {t("Auteurs et historique")}
      </a>
      <a href={links().revision} target="_blank" rel="noreferrer">
        {t("Révision {0}", props.article.revision)}
      </a>
      <a href={links().license} target="_blank" rel="noreferrer">
        CC BY-SA 4.0
      </a>
      <span>
        {t("Consulté le {0}", new Date(props.article.retrievedAt).toLocaleDateString(locale()))}
      </span>
    </div>
  );
}
