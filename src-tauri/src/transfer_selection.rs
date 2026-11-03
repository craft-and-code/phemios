//! Validate the server-owned partition of included and unchecked copy originals.
use serde_json::Value;
use std::collections::BTreeSet;
/// A shorter plan must identify every omitted request; missing or reordered originals remain errors.
pub(super) fn selected_rows(value: &Value, expected: &[&str]) -> Result<Vec<usize>, String> {
    let rows = value["items"]
        .as_array()
        .filter(|rows| rows.len() <= expected.len())
        .ok_or("Plan de copie incomplet.")?;
    let omitted = value["omitted_references"]
        .as_array()
        .filter(|rows| rows.len() <= expected.len())
        .ok_or("Exclusions de copie absentes ; mettez à jour Aède.")?;
    let mut hidden = BTreeSet::new();
    for value in omitted {
        let reference = value.as_str().ok_or("Exclusion de copie invalide.")?;
        if !expected.contains(&reference) || !hidden.insert(reference) {
            return Err("Exclusion de copie invalide.".into());
        }
    }
    let selected: Vec<usize> = expected
        .iter()
        .enumerate()
        .filter_map(|(i, reference)| (!hidden.contains(reference)).then_some(i))
        .collect();
    if rows.len() != selected.len()
        || rows
            .iter()
            .zip(&selected)
            .any(|(row, &i)| row["reference"] != expected[i])
    {
        return Err("Plan de copie incomplet ou réordonné.".into());
    }
    Ok(selected)
}

#[cfg(test)]
#[path = "transfer_selection_tests.rs"]
mod tests;
