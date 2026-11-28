//! HLS child resources keep the same opaque relay and public-DNS admission.
pub(super) fn rewrite(
    text: &str,
    base: &str,
    mut register: impl FnMut(&str) -> Result<String, String>,
) -> Result<String, String> {
    if !text.starts_with("#EXTM3U") || text.lines().count() > 8192 {
        return Err("Liste HLS invalide.".into());
    }
    if text.matches("URI=\"").count()
        + text
            .lines()
            .filter(|line| !line.starts_with('#') && !line.trim().is_empty())
            .count()
        > 4096
    {
        return Err("Liste HLS trop importante.".into());
    }
    let base = url::Url::parse(base).map_err(|_| "Adresse HLS invalide.")?;
    let mut output = String::new();
    for line in text.lines() {
        if !line.starts_with('#') && !line.trim().is_empty() {
            let address = base
                .join(line.trim())
                .map_err(|_| "Adresse HLS invalide.")?;
            output.push_str(&register(address.as_str())?);
        } else {
            let mut remaining = line;
            while let Some((before, after)) = remaining.split_once("URI=\"") {
                let (address, tail) = after.split_once('"').ok_or("Adresse HLS invalide.")?;
                let address = base.join(address).map_err(|_| "Adresse HLS invalide.")?;
                output.push_str(before);
                output.push_str("URI=\"");
                output.push_str(&register(address.as_str())?);
                output.push('"');
                remaining = tail;
            }
            output.push_str(remaining);
        }
        output.push('\n');
    }
    Ok(output)
}
