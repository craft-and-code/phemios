//! Bounded, device-local Ticketmaster Discovery requests and event projection.
use super::{
    nearby_position,
    projection::{link, text},
};
use serde_json::{Value, json};
use std::time::Duration;
use ureq::unversioned::transport::DefaultConnector;

const INVALID: &str = "Réponse Ticketmaster invalide.";

/// Admit a device-local Discovery key before building a query.
pub fn validate_ticketmaster_key(key: &str) -> Result<(), String> {
    if !(16..=128).contains(&key.len()) || !key.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err("Clé Ticketmaster invalide.".into());
    }
    Ok(())
}

fn geohash([latitude, longitude]: [f64; 2]) -> String {
    const BASE32: &[u8] = b"0123456789bcdefghjkmnpqrstuvwxyz";
    let mut ranges = [(-180., 180., longitude), (-90., 90., latitude)];
    let mut result = String::with_capacity(7);
    for group in 0..7 {
        let mut encoded = 0;
        for bit in 0..5 {
            let (lo, hi, value) = &mut ranges[(group * 5 + bit) % 2];
            let middle = (*lo + *hi) / 2.;
            encoded <<= 1;
            if *value >= middle {
                encoded |= 1;
                *lo = middle;
            } else {
                *hi = middle;
            }
        }
        result.push(char::from(BASE32[encoded]));
    }
    result
}

/// Read one music-event window. Keep authentication out of logs and return only public event fields.
pub fn ticketmaster_events(key: &str, position: [f64; 2]) -> Result<Value, String> {
    validate_ticketmaster_key(key)?;
    nearby_position(position)?;
    let position = position.map(|value| (value * 100.).round() / 100.);
    let config = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(15)))
        .max_redirects(0)
        .proxy(None)
        .build();
    let agent = ureq::Agent::with_parts(
        config,
        DefaultConnector::default(),
        crate::podcast::PublicResolver,
    );
    let mut response = agent
        .get("https://app.ticketmaster.com/discovery/v2/events.json")
        .header("Accept", "application/json")
        .query("apikey", key)
        .query("geoPoint", geohash(position))
        .query("radius", "75")
        .query("unit", "km")
        .query("classificationName", "music")
        .query("sort", "date,asc")
        .query("size", "15")
        .call()
        .map_err(|error| match error {
            ureq::Error::StatusCode(401 | 403) => "Clé Ticketmaster refusée.",
            ureq::Error::StatusCode(429) => "Limite Ticketmaster atteinte. Réessayez plus tard.",
            _ => "Ticketmaster indisponible. Réessayez plus tard.",
        })?;
    let body = response
        .body_mut()
        .with_config()
        .limit(2 * 1024 * 1024)
        .read_to_vec()
        .map_err(|_| INVALID)?;
    project(&serde_json::from_slice(&body).map_err(|_| INVALID)?)
}

fn project(value: &Value) -> Result<Value, String> {
    if value["page"]["totalElements"].as_u64() == Some(0) {
        return Ok(json!([]));
    }
    let rows = value["_embedded"]["events"]
        .as_array()
        .filter(|rows| rows.len() <= 15)
        .ok_or(INVALID)?;
    let mut items = Vec::new();
    let mut ids = std::collections::BTreeSet::new();
    for row in rows {
        let date = &row["dates"];
        if matches!(
            date["status"]["code"].as_str(),
            Some("canceled" | "postponed")
        ) {
            continue;
        }
        let (Some(id), Some(title), Some(day)) = (
            text(&row["id"]),
            text(&row["name"]),
            text(&date["start"]["localDate"]),
        ) else {
            continue;
        };
        if !ids.insert(id)
            || day.len() != 10
            || !day.bytes().enumerate().all(|(index, byte)| {
                if index == 4 || index == 7 {
                    byte == b'-'
                } else {
                    byte.is_ascii_digit()
                }
            })
        {
            continue;
        }
        let venue = &row["_embedded"]["venues"][0];
        items.push(json!({
            "id":id,"title":title,"date":day,"url":link(&row["url"]),
            "time":text(&date["start"]["localTime"]),"timezone":text(&date["timezone"]),
            "status":text(&date["status"]["code"]),"venue":text(&venue["name"]),
            "city":text(&venue["city"]["name"]),"country":text(&venue["country"]["name"]),
            "countryCode":text(&venue["country"]["countryCode"]),"address":text(&venue["address"]["line1"]),
            "info":null,"notice":null,"price":null
        }));
    }
    Ok(Value::Array(items))
}

#[cfg(test)]
#[path = "concerts_ticketmaster_tests.rs"]
mod tests;
