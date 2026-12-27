use super::{MAX_RULE_BYTES, MAX_RULES, Operand, Policy, Rule, addresses, ports, valid_text};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::hash::{DefaultHasher, Hash, Hasher};

pub fn candidates(rows: &[Value], template: &Policy, target_table: &str) -> BTreeMap<usize, Rule> {
    let identity = |item: &Value, table: &str, chain: &str| {
        Some((
            item["family"].as_str()?.to_owned(),
            item[table].as_str()?.to_owned(),
            item[chain].as_str()?.to_owned(),
        ))
    };
    let chains: HashMap<_, _> = rows
        .iter()
        .filter_map(|row| {
            let chain = row.get("chain")?;
            let hook = chain["hook"].as_str()?;
            if chain["type"] == "filter"
                && chain["prio"] == 0
                && matches!(hook, "input" | "forward" | "output")
            {
                Some((identity(chain, "table", "name")?, hook))
            } else {
                None
            }
        })
        .collect();
    let Ok(compiled) = template.compile(target_table, false) else {
        return BTreeMap::new();
    };
    let mut remaining = MAX_RULE_BYTES - rule_bytes(&compiled);
    rows.iter()
        .enumerate()
        .filter_map(|(index, row)| {
            let rule = row.get("rule")?;
            let key = identity(rule, "table", "chain")?;
            let hook = chains.get(&key)?;
            let rule = candidate(rule, &key.0, hook, index)?;
            // Validate against the same model and budget as a saved policy.
            let compiled = Policy {
                rules: vec![rule.clone()],
                ..Policy::default()
            }
            .compile(target_table, false)
            .ok()?;
            remaining = remaining.checked_sub(rule_bytes(&compiled))?;
            Some((index, rule))
        })
        .take(MAX_RULES - template.rules.len())
        .collect()
}

fn candidate(native: &Value, family: &str, hook: &str, index: usize) -> Option<Rule> {
    let expressions = native["expr"].as_array()?;
    let (verdict, conditions) = expressions.split_last()?;
    let action = ["accept", "drop"].into_iter().find(|action| {
        verdict.as_object().is_some_and(|object| object.len() == 1)
            && verdict.get(action).is_some_and(Value::is_null)
    })?;
    let comment = native["comment"].as_str().unwrap_or_default();
    let mut hash = DefaultHasher::new();
    for field in ["family", "table", "chain", "expr"] {
        native[field].to_string().hash(&mut hash);
    }
    native["handle"]
        .as_u64()
        .unwrap_or(index as u64)
        .hash(&mut hash);
    let id = format!("import-{:016x}", hash.finish());
    let mut rule = Rule::allow(&id, "Regla de nftables", hook);
    if valid_text(comment, "") {
        rule.name = comment.to_owned();
    }
    if valid_text(&rule.name, comment) {
        rule.comment = comment.to_owned();
    }
    rule.action = action.into();
    rule.family = match family {
        "inet" => String::new(),
        "ip" | "ip6" => family.to_owned(),
        _ => return None,
    };
    rule.counter = false;
    for (index, condition) in conditions.iter().enumerate() {
        if condition.as_object()?.len() != 1 {
            return None;
        }
        if let Some(counter) = condition.get("counter") {
            if index + 1 != conditions.len() || !(counter.is_null() || counter.is_object()) {
                return None;
            }
            rule.counter = true;
        } else {
            import_match(&mut rule, condition.get("match")?)?;
        }
    }
    Some(rule)
}

fn rule_bytes(compiled: &Value) -> usize {
    compiled["nftables"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|command| command["add"].get("rule").is_some())
        .map(|command| command.to_string().len())
        .sum()
}

fn import_match(rule: &mut Rule, value: &Value) -> Option<()> {
    let right = value.get("right")?;
    let left = value.get("left")?.as_object()?;
    let op = value["op"].as_str()?;
    if left.len() != 1 || !matches!(op, "==" | "!=") {
        return None;
    }
    if let Some(meta) = left.get("meta") {
        let field = match meta["key"].as_str()? {
            "iifname" => &mut rule.input,
            "oifname" => &mut rule.output,
            _ => return None,
        };
        let name = right.as_str()?;
        if op != "==" || !field.is_empty() || name.is_empty() {
            return None;
        }
        *field = name.to_owned();
        return Some(());
    }
    if let Some(ct) = left.get("ct") {
        if op != "==" || ct.as_object()?.len() != 1 || ct["key"] != "state" || !rule.ct.is_empty() {
            return None;
        }
        rule.ct = match right.get("set") {
            Some(set) => set
                .as_array()?
                .iter()
                .map(Value::as_str)
                .collect::<Option<Vec<_>>>()?
                .join(","),
            None => right.as_str()?.to_owned(),
        };
        return (!rule.ct.is_empty()).then_some(());
    }
    let payload = left.get("payload")?;
    let protocol = payload["protocol"].as_str()?;
    let field = payload["field"].as_str()?;
    let (operand, kind, literal) = match (protocol, field) {
        ("ip" | "ip6", "saddr" | "daddr") => {
            let items = right
                .get("set")
                .and_then(Value::as_array)
                .map(Vec::as_slice);
            let literal = items
                .unwrap_or(std::slice::from_ref(right))
                .iter()
                .map(|item| {
                    if let Some(address) = item.as_str() {
                        return Some(address.to_owned());
                    }
                    let prefix = item.get("prefix")?;
                    Some(format!(
                        "{}/{}",
                        prefix["addr"].as_str()?,
                        prefix["len"].as_u64()?
                    ))
                })
                .collect::<Option<Vec<_>>>()?
                .join(",");
            let (derived, _) = addresses(&literal).ok()?;
            if derived != protocol {
                return None;
            }
            let operand = if field == "saddr" {
                &mut rule.src
            } else {
                &mut rule.dst
            };
            (operand, "address", literal)
        }
        ("tcp" | "udp" | "sctp" | "dccp", "dport") => {
            let literal = if let Some(port) = right.as_u64() {
                port.to_string()
            } else {
                let [start, end] = right.get("range")?.as_array()?.as_slice() else {
                    return None;
                };
                format!("{}-{}", start.as_u64()?, end.as_u64()?)
            };
            ports(&literal).ok()?;
            (&mut rule.service, protocol, literal)
        }
        _ => return None,
    };
    if !matches!(operand, Operand::Reference(id) if id.is_empty()) {
        return None;
    }
    if op == "!=" {
        rule.negate.push(field.to_owned());
    }
    *operand = Operand::Inline {
        kind: kind.to_owned(),
        value: literal,
    };
    Some(())
}
