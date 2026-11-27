//! Read-only native-client smoke probe. Credentials arrive on stdin, never arguments.
use phemios_core::{cache::Cache, network::Client};
use std::io::Read;
use std::time::Instant;
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut input = String::new();
    std::io::stdin().take(8192).read_to_string(&mut input)?;
    let credentials: serde_json::Value = serde_json::from_str(&input)?;
    let value = |field: &str| {
        credentials[field]
            .as_str()
            .ok_or("missing credential field")
    };
    let client = Client::login(value("server")?, value("username")?, value("password")?)?;
    let start = Instant::now();
    let snapshot = client
        .snapshot()
        .map_err(|failure| format!("snapshot: {failure}"))?;
    let network_seconds = start.elapsed().as_secs_f64();
    if std::env::args().any(|arg| arg == "--catalogue-pages") {
        let checks = credentials["checks"]
            .as_array()
            .ok_or("missing page checks")?;
        let revision = &snapshot["catalogueOnDemand"]["revision"];
        if !revision.is_string() || snapshot["catalogueOnDemand"]["tracks"] != credentials["tracks"]
        {
            return Err("unexpected catalogue summary".into());
        }
        let mut results = Vec::new();
        for check in checks {
            let start = Instant::now();
            let path = check["path"].as_str().ok_or("missing page route")?;
            phemios_core::network::managed_account_request("GET", path, "phemios-local")?;
            let total = check["total"]
                .as_u64()
                .filter(|total| *total <= 100_000)
                .ok_or("invalid expected total")? as usize;
            let limit = check["limit"]
                .as_u64()
                .filter(|limit| (1..=200).contains(limit))
                .ok_or("invalid limit")? as usize;
            let parameters = check["query"].as_object().ok_or("missing query")?;
            let base: Vec<_> = parameters
                .iter()
                .map(|(key, value)| {
                    Ok((key.as_str(), value.as_str().ok_or("invalid query value")?))
                })
                .collect::<Result<_, &str>>()?;
            let mut names = Vec::new();
            let mut identities = std::collections::HashSet::new();
            let mut pages = 0;
            loop {
                let offset = names.len();
                let offset_arg = offset.to_string();
                let limit_arg = limit.to_string();
                let mut query = base.clone();
                query.extend([
                    ("offset", offset_arg.as_str()),
                    ("limit", limit_arg.as_str()),
                ]);
                let mut page = client
                    .request("GET", path, &query, None)
                    .map_err(|failure| format!("{} at {offset}: {failure}", check["id"]))?;
                phemios_core::federation::map(
                    &mut page,
                    phemios_core::federation::Source::Local,
                    true,
                )?;
                if page["total"] != total
                    || page["offset"] != offset
                    || page["limit"] != limit
                    || &page["catalog_revision"] != revision
                {
                    return Err(format!(
                        "unexpected page for {} at {offset}: {}",
                        check["id"], page["total"]
                    )
                    .into());
                }
                let rows = page["items"].as_array().ok_or("invalid page rows")?;
                if rows.len() != limit.min(total - offset) {
                    return Err("incomplete catalogue page".into());
                }
                for row in rows {
                    if let Some(reference) = row["reference"].as_str() {
                        if !identities.insert(reference.to_owned()) {
                            return Err("duplicate catalogue reference".into());
                        }
                        names.push(
                            row.get("title")
                                .or_else(|| row.get("name"))
                                .ok_or("missing name")?
                                .clone(),
                        );
                    } else {
                        names.push(row.clone());
                    }
                }
                pages += 1;
                if names.len() == total {
                    break;
                }
            }
            results.push(serde_json::json!({
                "id": check["id"], "names": names, "pages": pages,
                "seconds": start.elapsed().as_secs_f64(),
            }));
        }
        client.request("DELETE", "/api/auth/v1/session", &[], None)?;
        println!("{}", serde_json::json!(results));
        return Ok(());
    }
    let folder = std::env::temp_dir().join(format!(
        "phemios-probe-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)?
            .as_nanos()
    ));
    let cache = Cache::new(folder.clone());
    let start = Instant::now();
    let snapshot = cache.save(snapshot)?;
    let cache_seconds = start.elapsed().as_secs_f64();
    let artists = snapshot["artists"]
        .as_array()
        .ok_or("invalid artists")?
        .len();
    let albums = snapshot["albums"].as_array().ok_or("invalid albums")?;
    if std::env::args().any(|arg| arg == "--snapshot-only") {
        let demand = &snapshot["catalogueOnDemand"];
        let labels = snapshot["labels"]
            .as_array()
            .map(Vec::len)
            .unwrap_or_default();
        let tracks_on_demand = snapshot["tracksOnDemand"] == true;
        let bytes = std::fs::metadata(folder.join("catalog.json"))?.len();
        client.request("DELETE", "/api/auth/v1/session", &[], None)?;
        std::fs::remove_dir_all(folder)?;
        println!(
            "{}",
            serde_json::json!({
                "artists": artists, "albums": albums.len(), "labels": labels,
                "tracks_on_demand": tracks_on_demand, "cache_bytes": bytes,
                "network_seconds": network_seconds, "cache_seconds": cache_seconds,
            "catalogue_on_demand": demand
            })
        );
        return Ok(());
    }
    let mut images = 0;
    let mut unavailable = 0;
    for album in albums.iter().filter(|album| album["cover"] == true) {
        let reference = album["reference"].as_str().ok_or("invalid reference")?;
        let bytes = match client.artwork(reference, "cover") {
            Ok(bytes) => bytes,
            Err(_) => {
                unavailable += 1;
                continue;
            }
        };
        cache.save_image(&snapshot, reference, "cover", &bytes)?;
        if cache.image(&snapshot, reference, "cover")? != Some(bytes) {
            return Err("image cache mismatch".into());
        }
        images += 1;
        break;
    }
    if images == 0 {
        return Err("no readable cover found".into());
    }
    println!("Unavailable images before first readable cover: {unavailable}");
    if cache.load()?.as_ref() != Some(&snapshot) {
        return Err("catalog cache mismatch".into());
    }
    client.request("DELETE", "/api/auth/v1/session", &[], None)?;
    std::fs::remove_dir_all(folder)?;
    println!(
        "Native HTTP/cache probe passed: {artists} artists, {} albums, {images} verified cover.",
        albums.len()
    );
    Ok(())
}
