use super::*;

#[test]
fn encodes_ticketmaster_coordinates_and_refuses_invalid_positions() {
    assert_eq!(geohash([57.64911, 10.40744]), "u4pruyd");
    assert!(nearby_position([f64::NAN, 0.]).is_err());
}

#[test]
fn projects_music_dates_with_local_venues_and_ignores_canceled_events() {
    let scheduled = json!({"id":"1","name":"Test Concert","url":"https://example.com/tickets","dates":{"status":{"code":"onsale"},"start":{"localDate":"2027-04-04","localTime":"19:30:00"}},"_embedded":{"venues":[{"name":"Hall","city":{"name":"Example City"}}]}});
    let canceled = json!({"id":"2","name":"Cancelled","dates":{"status":{"code":"canceled"},"start":{"localDate":"2027-04-05"}}});
    let result =
        project(&json!({"page":{"totalElements":2},"_embedded":{"events":[scheduled,canceled]}}))
            .unwrap();
    assert_eq!(result.as_array().unwrap().len(), 1);
    assert_eq!(result[0]["city"], "Example City");
    assert_eq!(result[0]["date"], "2027-04-04");
    assert_eq!(
        project(&json!({"page":{"totalElements":0}})).unwrap(),
        json!([])
    );
}
