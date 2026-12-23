use std::{fs, process::Command};

use anyhow::Result;
use serde_json::Value;

#[test]
#[ignore = "requires MiniLM weights or a network connection"]
fn generates_and_reuses_recommendations() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let blog = dir.path().join("posts/2026");
    fs::create_dir_all(&blog)?;
    for (name, title) in [
        ("a.md", "Ownership and borrowing in Rust"),
        (
            "b.markdown",
            "Borrowing references in the Rust programming language",
        ),
        ("c.mdx", "Piano lessons for beginners"),
        ("d.md", "Hiking trails in the mountains"),
        ("e.md", "Baking chocolate chip cookies"),
    ] {
        fs::write(blog.join(name), format!("---\ntitle: {title}\n---\n"))?;
    }
    fs::write(blog.join("draft.md"), "---\ndraft: true\n---\n")?;
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_astro-related"));
    cmd.current_dir(dir.path())
        .args(["-i", "posts", "--cache-dir", "cache"]);
    if let Some(path) = std::env::var_os("MINILM_DIR") {
        cmd.arg("--model-dir").arg(fs::canonicalize(path)?);
    }
    assert!(cmd.status()?.success());
    let output = dir.path().join("recommendations.json");
    let first = fs::read(&output)?;
    let json: Value = serde_json::from_slice(&first)?;
    let posts = json.as_object().unwrap();
    assert_eq!(posts.len(), 5);
    assert!(!posts.contains_key("draft"));
    assert_eq!(json["a"][0]["slug"], "b");
    for (slug, row) in posts {
        let links = row.as_array().unwrap();
        assert_eq!(links.len(), 3);
        assert!(links.iter().all(|link| link["slug"] != *slug));
        assert!(
            links
                .windows(2)
                .all(|p| p[0]["similarity"].as_f64() >= p[1]["similarity"].as_f64())
        );
    }

    let second = cmd.output()?;
    assert!(second.status.success());
    assert!(String::from_utf8_lossy(&second.stderr).contains("Reused all 5"));
    assert_eq!(first, fs::read(&output)?);

    fs::write(
        blog.join("b.markdown"),
        "---\ntitle: Making sourdough bread\n---\n",
    )?;
    assert!(cmd.status()?.success());
    let changed = fs::read(&output)?;
    assert_ne!(first, changed);
    fs::write(blog.join("bad.md"), "---\nmissing closing delimiter")?;
    assert!(!cmd.output()?.status.success());
    assert_eq!(changed, fs::read(&output)?);
    Ok(())
}
